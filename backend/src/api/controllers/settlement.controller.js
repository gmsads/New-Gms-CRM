// Settlement: the client will not pay all of the balance, so the rest is given up.
// It closes the balance without counting as money received. The order works out the figures on save.
// Accounts and branch heads settle up to their limit; above it CEO, MD or Admin approves first.
const mongoose = require('mongoose');
const Order = require('../../domains/orders/order.model');
const PaymentLink = require('../../domains/integration/models/paymentLink.model');
const { logActivity } = require('../../utils/audit.logger');
const approvals = require('../../services/clientApproval.service');
const { FAULTS, isTop, limitOf, inr, r2, fail, textOf } = require('../../services/settleRules');

const NOT_YET = ['Draft', 'Pending_Approval'];
const dueOf = (o) => r2((o.grandTotal || 0) - (o.totalPaid || 0) - (o.settledAmount || 0));

const wrap = (fn) => async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw fail('Order not found.', 404);
    const order = await Order.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    if (!order || (req.user.role === 'BRANCH_HEAD' && !await approvals.inBranch(req.user, order))) throw fail('Order not found.', 404);
    // Only save if the order is still the one just read: no double click, no payment verified in between.
    const seen = { totalPaid: order.totalPaid, grandTotal: order.grandTotal };
    const entry = await fn(req, order);
    order.$where = seen;
    order.increment();
    await order.save();
    await logActivity({ action: entry.action, performedBy: req.user._id, performedByRole: req.user.role, targetModel: 'Order', targetId: order._id, newValue: { orderNumber: order.orderNumber, amount: entry.amount, reason: entry.reason }, req });
    if (entry.after) await entry.after();
    res.json({ success: true, data: { settledAmount: order.settledAmount, balanceDue: order.balanceDue, paymentStatus: order.paymentStatus, requested: Boolean(entry.requested) } });
  } catch (err) {
    if (['VersionError', 'DocumentNotFoundError'].includes(err.name)) return res.status(409).json({ success: false, message: 'This order just changed. Open it again and check the balance.' });
    if (err.status) return res.status(err.status).json({ success: false, message: err.message });
    console.error('[Settlement]', err.message);
    res.status(500).json({ success: false, message: 'Something went wrong. Please try again.' });
  }
};

/** Everything that must be true before a balance is given up. Checked again when a request is approved. */
async function checkOrder(order, amount) {
  if (['Cancelled', 'Canceled'].includes(order.status)) throw fail('This order is cancelled, so it owes nothing.', 422);
  if (NOT_YET.includes(order.status)) throw fail('This order is not confirmed yet. Correct the order instead.', 422);
  const due = dueOf(order);
  if (due <= 0) throw fail('This order has nothing left to pay.', 422);
  if (!Number.isFinite(amount) || amount <= 0) throw fail('Enter an amount greater than zero.');
  if (amount > due) throw fail(`Only ${inr(due)} is left to pay on this order.`);
  if (order.paymentRecords.some((p) => p.status === 'Pending')) throw fail('A payment on this order is waiting to be checked. Verify or reject it first.', 409);
  if (await PaymentLink.exists({ openFor: String(order._id), $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] })) throw fail('This order has an open payment link. Cancel the link first.', 409);
  return due;
}

function giveUp(order, { amount, reason, fault, by, byName, byRole }, due, user, approver) {
  order.settlements.push({ amount, reason, fault, by, byName, byRole, at: new Date(), ...(approver && { approvedBy: approver._id, approvedByName: approver.name }) });
  order.addTimelineEvent('Payment Settled', `${inr(amount)} given up by ${byName}${approver ? `, approved by ${approver.name}` : ''}. Fault: ${FAULTS[fault]}. ${due - amount > 0 ? `${inr(r2(due - amount))} still to pay. ` : ''}Reason: ${reason}`, user);
}

// ── POST /api/orders/:id/settle ── { amount, reason, fault }: amount is the part that is given up
exports.settle = wrap(async (req, order) => {
  const { user } = req;
  const reason = textOf(req.body?.reason);
  const fault = req.body?.fault;
  if (typeof fault !== 'string' || !Object.hasOwn(FAULTS, fault)) throw fail('Choose whose fault it was: our company, the client, or both.');
  const amount = r2(Number(req.body?.amount));
  const due = await checkOrder(order, amount);
  const open = order.settleRequests.find((q) => q.status === 'Waiting');
  if (open) throw fail(`A settlement of ${inr(open.amount)} on this order is already waiting for approval.`, 409);
  const by = { by: user._id, byName: user.name, byRole: user.role };

  // The limit is for the whole order, so a big amount cannot be given up in small parts.
  const already = order.settlements.filter((s) => !s.undoneAt).reduce((s, x) => s + x.amount, 0);
  if (r2(already + amount) > limitOf(user)) {
    order.settleRequests.push({ amount, reason, fault, ...by });
    order.addTimelineEvent('Settlement Requested', `${user.name} asked to give up ${inr(amount)}. CEO or MD has to approve. Reason: ${reason}`, user);
    return { action: 'ORDER_SETTLEMENT_REQUESTED', amount, reason, requested: true, after: () => approvals.tellSettleAsked(order, { amount, reason }, user) };
  }
  giveUp(order, { amount, reason, fault, ...by }, due, user);
  return { action: 'ORDER_SETTLED', amount, reason };
});

// ── POST /api/orders/:id/settle/:rowId/undo ── { reason }
exports.undo = wrap(async (req, order) => {
  const reason = textOf(req.body?.reason);
  const row = order.settlements.id(req.params.rowId);
  if (!row) throw fail('That settlement was not found.', 404);
  if (row.undoneAt) throw fail('That settlement was already undone.', 409);
  if (!isTop(req.user) && (row.approvedBy || row.amount > limitOf(req.user))) throw fail(`Only CEO, MD or Admin can undo a settlement above ${inr(limitOf(req.user))}.`, 403);
  Object.assign(row, { undoneAt: new Date(), undoneBy: req.user._id, undoneByName: req.user.name, undoneReason: reason });
  order.addTimelineEvent('Settlement Undone', `${inr(row.amount)} is to be collected again. Undone by ${req.user.name}. Reason: ${reason}`, req.user);
  return { action: 'ORDER_SETTLEMENT_UNDONE', amount: row.amount, reason };
});

// ── POST /api/client-approvals/settle/:id/:requestId/(approve|reject|cancel) ── { note }
const decide = (status) => wrap(async (req, order) => {
  const { user } = req;
  const q = order.settleRequests.id(req.params.requestId);
  if (!q) throw fail('That request was not found.', 404);
  if (q.status !== 'Waiting') throw fail('This request was already decided.', 409);
  if (status === 'Cancelled' && String(q.by) !== String(user._id)) throw fail('Only the person who asked can cancel it.', 403);
  const note = status === 'Rejected' ? textOf(req.body?.note) : typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
  if (status === 'Approved') giveUp(order, q, await checkOrder(order, q.amount), user, user);
  else order.addTimelineEvent(`Settlement ${status === 'Rejected' ? 'Not Approved' : 'Request Cancelled'}`, `${inr(q.amount)} stays to be collected. ${user.name}${note ? `: ${note}` : ''}`, user);
  Object.assign(q, { status, decidedBy: user._id, decidedByName: user.name, decidedAt: new Date(), note });
  return { action: { Approved: 'ORDER_SETTLED', Rejected: 'ORDER_SETTLEMENT_REJECTED', Cancelled: 'ORDER_SETTLEMENT_CANCELLED' }[status], amount: q.amount, reason: q.reason, after: status === 'Cancelled' ? null : () => approvals.tellSettleDecided(order, q, user) };
});
exports.approveRequest = decide('Approved');
exports.rejectRequest = decide('Rejected');
exports.cancelRequest = decide('Cancelled');
