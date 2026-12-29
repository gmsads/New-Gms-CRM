/**
 * clientUpdates.controller.js
 * What clients are told about their orders: the tracking page, their WhatsApp permission,
 * and the "your order is late" message a manager must approve.
 */
const { isOrderOf } = require('../../domains/orders/orderOwner');
const mongoose = require('mongoose');
const Order = require('../../domains/orders/order.model');
const DelayDecision = require('../../domains/notifications/models/delayDecision.model');
const optIn = require('../../domains/notifications/services/whatsappOptIn.service');
const messageSwitch = require('../../domains/notifications/services/messageSwitch.service');
const eventBus = require('../../core/events/eventBus.service');
const events = require('../../core/events/domainEvents');
const { getManagedUserIds } = require('../../utils/team.helper');
const { readTrackToken, trackUrl } = require('../../services/trackingLink.service');
const { getTracking } = require('../../services/orderTracking.service');
const delays = require('../../services/delayMessages.service');
const { createAuditLog } = require('../../guards/audit.helper');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) {
    if (!err.status) console.error('[client updates]', err);
    res.status(err.status || 500).json({ success: false, message: err.status ? err.message : 'Something went wrong. Please try again.' });
  }
};

// ── GET /api/public/track/:token (no login) ───────────────────────────────────
exports.publicTracking = wrap(async (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  const id = readTrackToken(req.params.token);
  if (!id) throw httpError(404, 'This link is not right. Please open it again from the message we sent you.');
  const data = await getTracking(id);
  if (data.gone) throw httpError(404, 'This order is no longer shown here. Please call us if you need help.');
  res.json({ success: true, data });
});

// ── One order: its link and the client's permission ───────────────────────────
const EVERY_ORDER = ['ADMIN', 'MD_CEO', 'CEO', 'COO', 'ACCOUNTS', 'OPERATION_MANAGER'];
const OWN_ORDERS = ['BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER', 'SALES_EXEC', 'SR_SALES_EXEC'];

async function orderFor(req) {
  const { role } = req.user;
  if (!EVERY_ORDER.includes(role) && !OWN_ORDERS.includes(role)) throw httpError(403, 'You cannot see client messages.');
  const order = mongoose.isValidObjectId(req.params.id)
    ? await Order.findOne({ _id: req.params.id, isDeleted: { $ne: true } }).select('salesExec handledBy client prospect clientSnapshot.phone status').lean() : null;
  if (!order) throw httpError(404, 'Order not found.');
  if (OWN_ORDERS.includes(role)) {
    const ids = await getManagedUserIds(req.user);
    if (ids && !isOrderOf(ids, order)) throw httpError(403, 'This order belongs to another team.');
  }
  return order;
}

exports.getOrder = wrap(async (req, res) => {
  const order = await orderFor(req);
  const live = !['Draft', 'Pending_Approval'].includes(order.status);
  res.json({ success: true, data: { link: live ? trackUrl(order._id, req) : null, whatsappOptIn: await optIn.isOptedIn(order, order.clientSnapshot?.phone) } });
});

exports.setPermission = wrap(async (req, res) => {
  const order = await orderFor(req);
  if (typeof req.body?.whatsappOptIn !== 'boolean') throw httpError(400, 'Say whether the client agreed.');
  if (req.body.whatsappOptIn && await optIn.hasStopped(order.clientSnapshot?.phone)) throw httpError(400, 'This client sent STOP on WhatsApp. They must send START to get messages again.');
  const saved = await optIn.setForOrder(order, req.body.whatsappOptIn, 'Order details');
  if (!saved) throw httpError(400, 'This order has no client record, so the permission could not be saved.');
  res.json({ success: true, data: { whatsappOptIn: req.body.whatsappOptIn } });
});

// ── Late orders waiting for a decision ────────────────────────────────────────
const decidersOnly = (user) => { if (!delays.DECIDERS.includes(user.role)) throw httpError(403, 'Only managers can decide this.'); };

/** Why the client can't get a WhatsApp message, or null. */
async function blockFor(order, off) {
  if (off) return off;
  if (!order.clientSnapshot?.phone) return 'There is no mobile number on this order';
  if (await optIn.hasStopped(order.clientSnapshot.phone)) return 'The client sent STOP on WhatsApp';
  return (await optIn.isOptedIn(order, order.clientSnapshot.phone)) ? null : 'The client has not agreed to WhatsApp messages';
}

exports.listDelays = wrap(async (req, res) => {
  decidersOnly(req.user);
  const [rows, off] = await Promise.all([delays.waiting(req.user), messageSwitch.whyOff(events.ORDER_DELAYED)]);
  const data = await Promise.all(rows.map(async ({ order, jobs, delayedAt }) => ({
    orderId: order._id,
    orderNumber: order.orderNumber,
    client: order.clientSnapshot?.company || order.clientSnapshot?.name || 'Client',
    phone: order.clientSnapshot?.phone || '',
    deliveryDate: order.deliveryDate || null,
    delayedAt,
    jobs: jobs.map(({ at, ...j }) => j),
    noMessage: await blockFor(order, off),
  })));
  res.json({ success: true, data });
});

// POST /api/client-updates/delays/:id  { action: 'approve' | 'dismiss', newDate, delayedAt }
exports.decideDelay = wrap(async (req, res) => {
  decidersOnly(req.user);
  const { action } = req.body || {};
  if (!['approve', 'dismiss'].includes(action)) throw httpError(400, 'Choose to tell the client or not.');
  const row = mongoose.isValidObjectId(req.params.id) ? (await delays.waiting(req.user, req.params.id))[0] : null;
  // The card on screen may be older than a new delay on the same order.
  if (!row || new Date(req.body.delayedAt).getTime() !== row.delayedAt.getTime()) throw httpError(409, 'This one was already decided or has changed. The list is refreshed.');

  let newDate;
  if (action === 'approve') {
    newDate = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.newDate)) ? new Date(`${req.body.newDate}T12:00:00+05:30`) : null;
    if (!newDate || Number.isNaN(newDate.getTime())) throw httpError(400, 'Pick the new date.');
    if (newDate.getTime() + 12 * 36e5 < Date.now()) throw httpError(400, 'The new date must be today or later.');
    if (newDate.getTime() > Date.now() + 366 * 864e5) throw httpError(400, 'The new date is too far away.');
  }
  const noMessage = action === 'approve' ? await blockFor(row.order, await messageSwitch.whyOff(events.ORDER_DELAYED)) : null;
  let decision;
  try {
    decision = await DelayDecision.create({
      order: row.order._id, delayedAt: row.delayedAt, newDate, decidedBy: req.user._id,
      decision: action === 'approve' ? 'Approved' : 'Dismissed', messaged: action === 'approve' && !noMessage,
    });
  } catch (err) {
    if (err.code === 11000) throw httpError(409, 'Someone else already decided this one. The list is refreshed.');
    throw err;
  }
  await createAuditLog({ action: action === 'approve' ? 'DELAY_APPROVED' : 'DELAY_DISMISSED', performedBy: req.user, newValue: { orderNumber: row.order.orderNumber }, req });
  if (decision.messaged) {
    const { lineItems, ...order } = row.order;
    await eventBus.publish(events.ORDER_DELAYED, { ...order, newDate, decisionId: decision._id });
  }
  const message = action === 'dismiss' ? 'The client was not told.'
    : decision.messaged ? 'The message is on its way to the client.' : 'The new date is on the tracking page. No WhatsApp message was sent.';
  res.json({ success: true, message });
});
