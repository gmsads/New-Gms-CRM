/**
 * delayMessages.service.js
 * Orders with a late job that a manager has not yet decided on. The late flag lives on the job,
 * so clearing the delay or finishing the job removes it from this list by itself.
 */
const { contactOf, orderScope } = require('../domains/orders/orderOwner');
const Order = require('../domains/orders/order.model');
const DelayDecision = require('../domains/notifications/models/delayDecision.model');
const { CLOSED } = require('./jobFlow.service');
const { getManagedUserIds } = require('../utils/team.helper');

const RECENT_DAYS = 30;
// Production, service and operations managers look after every order's jobs; sales managers and
// branch heads only see orders from their own people.
const WHOLE_COMPANY = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'];
const OWN_TEAM = ['BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const DECIDERS = [...WHOLE_COMPANY, ...OWN_TEAM];

const lateJobs = (order) => (order.lineItems || []).flatMap((li) => [['Printing', li.productionWorkflow, li.productionWorkflow?.delayNote], ['Fitting', li.serviceWorkflow, li.serviceWorkflow?.delayNote]]
  .filter(([, w]) => w?.isDelayed && w.delayedAt)
  .map(([where, w, note]) => ({ item: li.description, where, reason: w.delayReason || 'Other', note: note || '', at: w.delayedAt })));

async function waiting(user, onlyOrderId) {
  if (!DECIDERS.includes(user.role)) return [];
  const since = new Date(Date.now() - RECENT_DAYS * 864e5);
  const late = (wf) => ({ lineItems: { $elemMatch: { [`${wf}.isDelayed`]: true, [`${wf}.delayedAt`]: { $gte: since } } } });
  const filter = { status: { $nin: CLOSED }, orderType: { $ne: 'Historical' }, $or: [late('productionWorkflow'), late('serviceWorkflow')] };
  if (onlyOrderId) filter._id = onlyOrderId;
  if (OWN_TEAM.includes(user.role)) {
    const ids = await getManagedUserIds(user);
    if (ids) filter.$and = [orderScope(ids)];
  }
  const orders = await Order.find(filter)
    .select('orderNumber clientSnapshot.name clientSnapshot.company clientSnapshot.phone client prospect deliveryDate lineItems.description lineItems.productionWorkflow lineItems.serviceWorkflow')
    .sort({ deliveryDate: 1 }).limit(100).lean();
  const decided = await DelayDecision.aggregate([
    { $match: { order: { $in: orders.map((o) => o._id) } } },
    { $group: { _id: '$order', upTo: { $max: '$delayedAt' } } },
  ]);
  const upTo = new Map(decided.map((d) => [String(d._id), new Date(d.upTo).getTime()]));
  return orders.map((o) => {
    const jobs = lateJobs(o);
    const newest = Math.max(...jobs.map((j) => new Date(j.at).getTime()));
    return { order: o, jobs, delayedAt: new Date(newest) };
  }).filter((r) => r.jobs.length && r.delayedAt.getTime() > (upTo.get(String(r.order._id)) || 0));
}

/** Bell alert to the seller's manager, who decides whether the client is told. */
async function tellDeciders(order, by) {
  try {
    const User = require('../domains/users/user.model');
    const Notification = require('../domains/hr/notification.model');
    const who = contactOf(order);
    const seller = who && await User.findById(who._id || who).select('reportingManager').lean();
    const boss = seller?.reportingManager && await User.findOne({ _id: seller.reportingManager, status: { $in: ['ACTIVE', 'PROBATION'] } }).select('role').lean();
    const people = boss && DECIDERS.includes(boss.role) ? [boss] : await User.find({ role: 'ADMIN', status: 'ACTIVE' }).select('_id').lean();
    await Notification.insertMany(people.filter((p) => String(p._id) !== String(by._id)).map((p) => ({
      recipient: p._id, sender: by._id, type: 'System', title: `Tell the client? ${order.orderNumber} is late`.slice(0, 120),
      message: 'Pick a new date and decide if the client gets a message.', link: '/client-updates',
    })));
  } catch (err) { console.error('[DelayMessages] alert:', err.message); }
}

module.exports = { waiting, tellDeciders, DECIDERS };
