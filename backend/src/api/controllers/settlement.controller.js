// Settlement: the client will not pay all of the balance, so the rest is given up.
// It closes the balance without counting as money received. The order works out the figures on save.
const mongoose = require('mongoose');
const Order = require('../../domains/orders/order.model');
const PaymentLink = require('../../domains/integration/models/paymentLink.model');
const { logActivity } = require('../../utils/audit.logger');

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const r2 = (n) => Math.round(n * 100) / 100;
const reasonOf = (v) => {
  const reason = typeof v === 'string' ? v.trim() : '';
  if (!reason) throw fail('Write the reason.');
  if (reason.length > 500) throw fail('Keep the reason under 500 letters.');
  return reason;
};
const NOT_YET = ['Draft', 'Pending_Approval'];

const wrap = (fn) => async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw fail('Order not found.', 404);
    const order = await Order.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!order) throw fail('Order not found.', 404);
    // Only save if the order is still the one just read: no double click, no payment verified in between.
    const seen = { totalPaid: order.totalPaid, grandTotal: order.grandTotal };
    const entry = await fn(req, order);
    order.$where = seen;
    order.increment();
    await order.save();
    await logActivity({ action: entry.action, performedBy: req.user._id, performedByRole: req.user.role, targetModel: 'Order', targetId: order._id, newValue: { orderNumber: order.orderNumber, amount: entry.amount, reason: entry.reason }, req });
    res.json({ success: true, data: { settledAmount: order.settledAmount, balanceDue: order.balanceDue, paymentStatus: order.paymentStatus } });
  } catch (err) {
    if (['VersionError', 'DocumentNotFoundError'].includes(err.name)) return res.status(409).json({ success: false, message: 'This order just changed. Open it again and check the balance.' });
    if (err.status) return res.status(err.status).json({ success: false, message: err.message });
    console.error('[Settlement]', err.message);
    res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
};

// ── POST /api/orders/:id/settle ── { amount, reason }: amount is the part that is given up
exports.settle = wrap(async (req, order) => {
  const reason = reasonOf(req.body?.reason);
  if (['Cancelled', 'Canceled'].includes(order.status)) throw fail('This order is cancelled, so it owes nothing.', 422);
  if (NOT_YET.includes(order.status)) throw fail('This order is not confirmed yet. Correct the order instead.', 422);
  const due = r2((order.grandTotal || 0) - (order.totalPaid || 0) - (order.settledAmount || 0));
  if (due <= 0) throw fail('This order has nothing left to pay.', 422);
  const amount = r2(Number(req.body?.amount));
  if (!Number.isFinite(amount) || amount <= 0) throw fail('Enter an amount greater than zero.');
  if (amount > due) throw fail(`Only ${inr(due)} is left to pay on this order.`);
  if (order.paymentRecords.some((p) => p.status === 'Pending')) throw fail('A payment on this order is waiting to be checked. Verify or reject it first.', 409);
  if (await PaymentLink.exists({ openFor: String(order._id), $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] })) throw fail('This order has an open payment link. Cancel the link first.', 409);

  order.settlements.push({ amount, reason, by: req.user._id, byName: req.user.name, byRole: req.user.role, at: new Date() });
  order.addTimelineEvent('Payment Settled', `${inr(amount)} given up by ${req.user.name}. ${due - amount > 0 ? `${inr(r2(due - amount))} still to pay. ` : ''}Reason: ${reason}`, req.user);
  return { action: 'ORDER_SETTLED', amount, reason };
});

// ── POST /api/orders/:id/settle/:rowId/undo ── { reason }
exports.undo = wrap(async (req, order) => {
  const reason = reasonOf(req.body?.reason);
  const row = order.settlements.id(req.params.rowId);
  if (!row) throw fail('That settlement was not found.', 404);
  if (row.undoneAt) throw fail('That settlement was already undone.', 409);
  Object.assign(row, { undoneAt: new Date(), undoneBy: req.user._id, undoneByName: req.user.name, undoneReason: reason });
  order.addTimelineEvent('Settlement Undone', `${inr(row.amount)} is to be collected again. Undone by ${req.user.name}. Reason: ${reason}`, req.user);
  return { action: 'ORDER_SETTLEMENT_UNDONE', amount: row.amount, reason };
});
