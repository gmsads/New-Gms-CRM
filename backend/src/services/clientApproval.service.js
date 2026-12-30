/**
 * Approvals about a client's money, in one place for CEO, MD, Admin, branch heads and Accounts:
 *   1. new orders from a client with old dues or an earlier settlement (order.clientHold)
 *   2. settlements above the asker's limit (order.settleRequests), decided by CEO, MD or Admin only
 */
const mongoose = require('mongoose');
const Order = require('../domains/orders/order.model');
const User = require('../domains/users/user.model');
const Notification = require('../domains/hr/notification.model');
const risk = require('./clientRisk.service');
const { isHeld } = require('./orderAttention');
const { isOrderOf, orderScope } = require('../domains/orders/orderOwner');
const { getClientUserIds, getAccessibleUserIds } = require('../utils/team.helper');
const { logActivity } = require('../utils/audit.logger');
const escapeRegex = require('../utils/escapeRegex');
const { LIMITS, TOP, isTop, limitOf, inr, r2, fail, textOf } = require('./settleRules');

const PAGE = '/client-approvals';
const WORKING = ['ACTIVE', 'PROBATION'];
const NOT_STARTED = ['Draft', 'Pending_Approval'];
const DECIDERS = ['ADMIN', 'MD_CEO', 'BRANCH_HEAD', 'ACCOUNTS'];
const LIVE = { isDeleted: { $ne: true } };
const same = (a, b) => String(a?._id || a || '') === String(b?._id || b || '');
const clientOf = (o) => o.clientSnapshot?.company || o.clientSnapshot?.name || 'this client';

const tell = async (ids, title, message, sender) => {
  const to = [...new Set(ids.filter(Boolean).map((i) => String(i._id || i)))].filter((id) => id !== String(sender));
  if (!to.length) return;
  await Notification.insertMany(to.map((recipient) => ({ recipient, sender, type: 'System', title, message, link: PAGE, priority: 'HIGH' }))).catch((e) => console.error('[Client approval] alert:', e.message));
};
const topPeople = () => User.find({ role: { $in: TOP }, status: { $in: WORKING } }).distinct('_id');
const inBranch = async (user, order) => isOrderOf(await getClientUserIds(user) || [], order);

// ── New orders ───────────────────────────────────────────────────────────────

const tellApprovers = async (order, user) => {
  const h = order.clientHold;
  const ids = await topPeople();
  if (h.amount <= LIMITS.ACCOUNTS) ids.push(...await User.find({ role: 'ACCOUNTS', status: { $in: WORKING } }).distinct('_id'));
  if (h.amount <= LIMITS.BRANCH_HEAD) {
    const heads = await User.find({ role: 'BRANCH_HEAD', status: { $in: WORKING } }).select('role homeBranch').lean();
    for (const head of heads) if (await inBranch(head, order)) ids.push(head._id);
  }
  await tell(ids, `Approve this client? ${clientOf(order)}`, `${user.name} entered order ${order.orderNumber} for ${inr(order.grandTotal)}. ${risk.why(h)}.`, user._id);
};
exports.tellApprovers = tellApprovers;

/** What the client owes today, not when the order was entered. */
const recordNow = async (order) => {
  const r = await risk.lookUp(risk.keysOf(order.clientSnapshot || {}, null, order.clientHold), order._id);
  return { ...r, amount: r2(r.overdue + r.settled) };
};

const markApproved = (order, user, note) => {
  Object.assign(order.clientHold, { status: 'Approved', decidedBy: user._id, decidedByName: user.name, decidedAt: new Date(), note, orderValue: order.grandTotal || 0 });
  order.addTimelineEvent('Client Approved', `${user.name} approved this client. ${risk.why(order.clientHold)}.${note ? ` Note: ${note}` : ''}`, user);
};

/** Called first when an order is confirmed. True: the order waits, so nothing else may happen to it. */
exports.holdBeforeConfirm = async (order, user) => {
  const was = order.clientHold?.status;
  if (was === 'Approved' || !NOT_STARTED.includes(order.status)) return false;
  if (was === 'Waiting' && order.status === 'Pending_Approval') return true;
  if (was !== 'Waiting' && !await risk.holdIfNeeded(order, user)) return false;
  order.clientHold.orderValue = order.grandTotal || 0;
  // CEO, MD or Admin entering their own order has already decided.
  if (isTop(user) && same(order.salesExec, user)) { markApproved(order, user, ''); return false; }
  order.status = 'Pending_Approval';
  order.addTimelineEvent('Client Approval Needed', `${risk.why(order.clientHold)}. The order waits until it is approved.`, user);
  await order.save();
  await tellApprovers(order, user);
  return true;
};

const valueOf = (o) => (o.lineItems || []).reduce((s, i) => s + (i.quantity || 0) * (i.unitPrice || 0) * (1 - (i.discount || 0) / 100) * (1 + (i.gstRate || 0) / 100), 0);

/** After an edit, before it is saved. True when the approvers have to be told. A hold is never lifted by an edit. */
exports.recheckAfterEdit = async (order, old, user) => {
  const h = old.clientHold;
  if (h?.status === 'Waiting') { // stays waiting, whoever edits it; the new number is checked as well
    const keys = risk.keysOf(order.clientSnapshot || {}, null, order.clientHold);
    const r = await risk.lookUp(keys, order._id);
    Object.assign(order.clientHold, { phones: keys.phones, gsts: keys.gsts, amount: r2(r.overdue + r.settled), overdue: r.overdue, settled: r.settled, ours: r.ours, orderValue: r2(valueOf(order)) });
    return false;
  }
  // A draft is checked when it is sent. An order whose work has started is never pulled back.
  if (isHeld(old) || !(old.status === 'Pending_Approval' || (old.status === 'Confirmed' && old.verificationStatus === 'Pending'))) return false;
  const ids = (o) => { const k = risk.keysOf(o.clientSnapshot || {}); return JSON.stringify([k.phones.sort(), k.gsts.sort()]); };
  const otherClient = ids(order) !== ids(old);
  const bigger = h?.status === 'Approved' && valueOf(order) > (h.orderValue || 0) + 1;
  if (!otherClient && !bigger) return false;
  const before = order.clientHold?.toObject ? order.clientHold.toObject() : order.clientHold;
  if (!await risk.holdIfNeeded(order, user)) { order.clientHold = before; return false; }
  if (isTop(user)) { markApproved(order, user, ''); order.clientHold.orderValue = r2(valueOf(order)); return false; }
  order.clientHold.orderValue = r2(valueOf(order));
  order.status = 'Pending_Approval';
  order.addTimelineEvent('Client Approval Needed', `${bigger && !otherClient ? 'The order value went up after it was approved' : 'The client details changed'}. ${risk.why(order.clientHold)}.`, user);
  return true;
};

exports.decideHold = async (id, decision, body, user, req) => {
  if (!mongoose.isValidObjectId(id)) throw fail('Order not found.', 404);
  const order = await Order.findOne({ _id: id, ...LIVE });
  if (!order || (user.role === 'BRANCH_HEAD' && !await inBranch(user, order))) throw fail('Order not found.', 404);
  if (order.clientHold?.status !== 'Waiting' || !NOT_STARTED.includes(order.status)) throw fail('This order was already decided.', 409);
  if (!isTop(user) && (same(order.salesExec, user) || same(order.clientHold.askedBy, user))) throw fail('You cannot decide your own order.', 403);
  const now = await recordNow(order);
  if (now.amount > limitOf(user)) throw fail(`You can decide up to ${inr(limitOf(user))}. This client's record is ${inr(now.amount)}, so CEO or MD has to decide.`, 403);
  const yes = decision === 'approve';
  const note = yes ? (typeof body?.note === 'string' ? body.note.trim().slice(0, 500) : '') : textOf(body?.note, 'reason');
  if (now.amount > 0) Object.assign(order.clientHold, { amount: now.amount, overdue: now.overdue, settled: now.settled, ours: now.ours });
  if (yes) markApproved(order, user, note);
  else {
    Object.assign(order.clientHold, { status: 'Rejected', decidedBy: user._id, decidedByName: user.name, decidedAt: new Date(), note });
    order.status = 'Draft';
    order.addTimelineEvent('Client Approval Refused', `${user.name} did not approve this client. Reason: ${note}`, user);
  }
  order.$where = { 'clientHold.status': 'Waiting' }; // only the first decision counts
  order.increment();
  await order.save();
  await logActivity({ action: yes ? 'CLIENT_ORDER_APPROVED' : 'CLIENT_ORDER_REJECTED', performedBy: user._id, performedByRole: user.role, targetModel: 'Order', targetId: order._id, newValue: { orderNumber: order.orderNumber, amount: now.amount, reason: note }, req });
  // The usual rules still apply: under 50% advance it now waits for the low-advance approval.
  const after = yes ? await require('./workflows/orderWorkflow.service').confirmOrder(order._id, user) : order;
  await tell([order.salesExec, order.handledBy], yes ? `Client approved: ${clientOf(order)}` : `Client not approved: ${clientOf(order)}`,
    yes ? `${user.name} approved order ${order.orderNumber}.${after.status === 'Pending_Approval' ? ' It now waits for the low advance approval.' : ''}` : `${user.name} did not approve order ${order.orderNumber}: ${note}`, user._id);
  return { status: after.status, hold: order.clientHold.status };
};

// ── Settlements above the limit ──────────────────────────────────────────────

exports.tellSettleAsked = async (order, q, user) => tell(await topPeople(), `Approve a settlement of ${inr(q.amount)}?`, `${user.name} asks to settle ${inr(q.amount)} on order ${order.orderNumber}, ${clientOf(order)}. Reason: ${q.reason}`, user._id);
exports.tellSettleDecided = (order, q, user) => tell([q.by], `Settlement ${q.status === 'Approved' ? 'approved' : 'not approved'}: ${inr(q.amount)}`, `${user.name} ${q.status === 'Approved' ? 'approved' : 'did not approve'} it for order ${order.orderNumber}, ${clientOf(order)}.${q.note ? ` ${q.note}` : ''}`, user._id);

// ── The approvals page ───────────────────────────────────────────────────────

const SHOW = 'orderNumber status createdAt grandTotal totalPaid settledAmount balanceDue clientSnapshot.name clientSnapshot.company clientSnapshot.phone clientSnapshot.alternateMobile clientSnapshot.gstin prospect salesExec handledBy clientHold settleRequests paymentRecords.amount paymentRecords.status';
const scopeOf = async (user) => {
  if (['ADMIN', 'MD_CEO', 'ACCOUNTS'].includes(user.role)) return {};
  const ids = user.role === 'BRANCH_HEAD' ? await getClientUserIds(user) : await getAccessibleUserIds(user);
  return ids ? orderScope(ids) : { _id: null };
};
const WAITING_HOLD = { 'clientHold.status': 'Waiting', status: { $in: NOT_STARTED } };
const seesSettle = (user) => DECIDERS.includes(user.role);
const base = (o) => ({ id: o._id, orderNumber: o.orderNumber, client: o.clientSnapshot?.company || o.clientSnapshot?.name || '', contact: o.clientSnapshot?.company ? o.clientSnapshot?.name || '' : '', value: o.grandTotal || 0, received: o.totalPaid || 0, checking: r2((o.paymentRecords || []).filter((p) => p.status === 'Pending').reduce((s, p) => s + (p.amount || 0), 0)), executive: o.salesExec?.name || '', at: o.createdAt });

exports.list = async (user) => {
  const scope = await scopeOf(user);
  const q = (filter, sort, n) => Order.find({ ...LIVE, $and: [scope, filter] }).select(SHOW).sort(sort).limit(n).populate({ path: 'salesExec', select: 'name', options: { includeDeleted: true } }).lean();
  const [held, asked, done, doneAsked] = await Promise.all([
    q(WAITING_HOLD, { 'clientHold.askedAt': 1 }, 100),
    seesSettle(user) ? q({ settleRequests: { $elemMatch: { status: 'Waiting' } } }, { updatedAt: 1 }, 100) : [],
    q({ 'clientHold.status': { $in: ['Approved', 'Rejected'] } }, { 'clientHold.decidedAt': -1 }, 40),
    seesSettle(user) ? q({ settleRequests: { $elemMatch: { status: { $in: ['Approved', 'Rejected', 'Cancelled'] } } } }, { updatedAt: -1 }, 40) : [],
  ]);
  const decides = DECIDERS.includes(user.role);
  const limit = limitOf(user);
  const orders = await Promise.all(held.map(async (o) => {
    const r = await recordNow(o);
    const h = o.clientHold;
    // Sales people see the amounts; the other orders and reasons are for the people who decide.
    const record = decides ? r : { overdue: r.overdue, pending: r.pending, settled: r.settled, ours: r.ours, client: r.client, both: r.both };
    return { ...base(o), askedBy: h.askedByName || '', askedAt: h.askedAt, amount: r.amount, record, canDecide: decides && r.amount <= limit && (isTop(user) || !(same(o.salesExec, user) || same(h.askedBy, user))) };
  }));
  const settles = asked.flatMap((o) => o.settleRequests.filter((x) => x.status === 'Waiting').map((x) => ({
    ...base(o), request: x._id, amount: x.amount, balance: risk.dueOf(o), reason: x.reason, fault: x.fault, askedBy: x.byName || '', askedAt: x.at, canDecide: isTop(user), canCancel: !isTop(user) && same(x.by, user),
  })));
  const decided = [
    ...done.map((o) => ({ ...base(o), key: `o${o._id}`, kind: 'order', result: o.clientHold.status, by: o.clientHold.decidedByName || '', decidedAt: o.clientHold.decidedAt, note: o.clientHold.note || '', canAskAgain: o.clientHold.status === 'Rejected' && o.status === 'Draft' && !decides })),
    ...doneAsked.flatMap((o) => o.settleRequests.filter((x) => x.status !== 'Waiting').map((x) => ({ ...base(o), key: String(x._id), kind: 'settle', amount: x.amount, result: x.status, by: x.decidedByName || '', decidedAt: x.decidedAt, note: x.note || '' }))),
  ].sort((a, b) => new Date(b.decidedAt || 0) - new Date(a.decidedAt || 0)).slice(0, 40);
  return { orders, settles, decided, limit: Number.isFinite(limit) ? limit : null, decides };
};

/** Things this person can act on, for the number in the menu. */
exports.count = async (user) => {
  const scope = await scopeOf(user);
  const count = (f) => Order.countDocuments({ ...LIVE, $and: [scope, f] });
  if (isTop(user)) { const [a, b] = await Promise.all([count(WAITING_HOLD), count({ settleRequests: { $elemMatch: { status: 'Waiting' } } })]); return a + b; }
  return count(DECIDERS.includes(user.role) ? { ...WAITING_HOLD, 'clientHold.amount': { $lte: limitOf(user) } } : WAITING_HOLD);
};

/** A branch head has no orders page, so the branch's unpaid orders are listed here to settle. */
exports.unpaid = async (user, search) => {
  const and = [await scopeOf(user), { status: { $nin: [...NOT_STARTED, 'Cancelled', 'Canceled'] }, balanceDue: { $gt: 0 } }];
  const s = typeof search === 'string' ? search.trim().slice(0, 100) : '';
  if (s) { const re = new RegExp(escapeRegex(s), 'i'); and.push({ $or: [{ orderNumber: re }, { 'clientSnapshot.name': re }, { 'clientSnapshot.company': re }, { 'clientSnapshot.phone': re }] }); }
  const rows = await Order.find({ ...LIVE, $and: and }).select(SHOW).sort({ balanceDue: -1, _id: 1 }).limit(50).populate({ path: 'salesExec', select: 'name', options: { includeDeleted: true } }).lean();
  return rows.map((o) => ({ ...base(o), balance: risk.dueOf(o), settled: o.settledAmount || 0, waiting: (o.settleRequests || []).find((x) => x.status === 'Waiting')?.amount || 0 }));
};

exports.DECIDERS = DECIDERS;
exports.inBranch = inBranch;
