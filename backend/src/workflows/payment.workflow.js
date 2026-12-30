/**
 * payment.workflow.js
 * Orchestrates payment collection → verification → order status update.
 *
 * Flow:
 *  1. Sales Exec records payment + uploads proof  → status: Pending
 *  2. Manager/Admin verifies → status: Verified
 *     → Order paymentRecords updated
 *     → Order paymentStatus recalculated
 *     → If fully paid → timeline event
 *  3. Manager rejects → status: Rejected (with note)
 *     → Sales Exec must re-upload
 */

const { isOrderOf } = require('../domains/orders/orderOwner');
const Payment  = require('../domains/payments/payment.model');
const Order    = require('../domains/orders/order.model');
const eventBus = require('../core/events/eventBus.service');
const domainEvents = require('../core/events/domainEvents');
const { saveBase64ToFileIfDataUrl } = require('../utils/fileStorage.helper');
const { getAccessibleUserIds } = require('../utils/team.helper');
const { isHeld } = require('../services/orderAttention');

const SALES_SCOPED = ['SALES_EXEC', 'SR_SALES_EXEC', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
// http(s) links and server paths (/uploads/...) only: no javascript:, data: or other schemes.
const isSafeLink = (url) => typeof url === 'string' && (/^https?:\/\//i.test(url) || /^\/(?!\/)/.test(url));

// ─── Step 1: Record a payment ─────────────────────────────────────────────────
/**
 * recordPayment
 * Called by Sales Exec after receiving cash/UPI/bank transfer.
 *
 * @param {Object} data - { orderId, amount, method, proofUrl, proofType, reference, paymentType, notes }
 * @param {Object} user - req.user
 */
const recordPayment = async (data, user, session = null) => {
  const { orderId, method, proofUrl, proofType, reference, paymentType, notes } = data;
  // Verifying a refund here would add it to the money received, so it goes through the Refunds screen.
  if (paymentType === 'Refund') throw Object.assign(new Error('Use the Refunds screen to ask for a refund.'), { statusCode: 400 });
  // A payment is a positive, finite amount. Negative or text amounts used to be stored as-is.
  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw Object.assign(new Error('Enter a payment amount greater than zero.'), { statusCode: 400 });
  }
  // Load order
  if (!require('mongoose').isValidObjectId(orderId)) throw Object.assign(new Error('Order not found.'), { statusCode: 404 });
  const order = await Order.findById(orderId).session(session);
  if (!order) throw Object.assign(new Error('Order not found.'), { statusCode: 404 });

  // Sales people may only record payments on their own (or their team's) orders.
  if (SALES_SCOPED.includes(user.role)) {
    const allowed = await getAccessibleUserIds(user);
    if (allowed && order.salesExec && !isOrderOf(allowed, order)) {
      throw Object.assign(new Error('This order belongs to someone outside your team.'), { statusCode: 403 });
    }
  }

  // Business rule: no payments on cancelled orders, or on completed orders that are fully paid.
  // A completed job can still collect its balance (clients often pay on installation).
  // Money already taken online is always recorded, even on an order that was settled for less.
  const settled = user.role === 'SYSTEM' ? 0 : order.settledAmount || 0;
  const balanceLeft = Math.round(((order.grandTotal || 0) - (order.totalPaid || 0) - settled) * 100) / 100;
  if (settled > 0 && balanceLeft <= 0) {
    throw Object.assign(new Error('This order was settled, so nothing is left to pay. If the client is paying now, ask Accounts to undo the settlement first.'), { statusCode: 409 });
  }
  if (order.status === 'Cancelled' || (order.status === 'Completed' && balanceLeft <= 0)) {
    throw Object.assign(
      new Error(`Cannot record payment. Order status is: ${order.status}`),
      { statusCode: 422 }
    );
  }

  // More than the order still owes is usually a typing mistake, so ask first. Payments waiting for
  // verification count too. The person can still record it: clients do sometimes pay extra.
  const waiting = order.paymentRecords.filter((p) => p.status === 'Pending').reduce((s, p) => s + p.amount, 0);
  const left = Math.max(0, Math.round((balanceLeft - waiting) * 100) / 100);
  const extra = Math.round((amount - left) * 100) / 100;
  if (extra > 1 && String(data.confirmExtra) !== 'true') {
    const inr = (n) => `₹${n.toLocaleString('en-IN')}`;
    throw Object.assign(
      new Error(`This is ${inr(extra)} more than this order still owes (${inr(left)}${waiting ? `, after ${inr(waiting)} waiting for verification` : ''}).`),
      { statusCode: 409, code: 'PAYMENT_OVER_BALANCE', data: { left, waiting, extra } }
    );
  }

  const cleanProofUrl = await saveBase64ToFileIfDataUrl(proofUrl, 'payments/proofs');
  // Managers open the proof link with window.open(); only web links and uploaded files are allowed.
  if (cleanProofUrl && !isSafeLink(cleanProofUrl)) {
    throw Object.assign(new Error('The payment proof must be an uploaded file or a web link.'), { statusCode: 400 });
  }

  // Create Payment document
  const paymentDocs = await Payment.create([{
    order:       orderId,
    prospect:    order.prospect,
    client:      order.client,
    amount:      Number(amount),
    method,
    reference,
    proofUrl: cleanProofUrl,
    proofType,
    paymentType: paymentType || (order.advancePaid === 0 ? 'Advance' : 'Partial'),
    collectedBy: user._id,
    collectedAt: new Date(),
    notes,
    status: 'Pending',
  }], { session });
  
  const payment = paymentDocs[0];

  // Add pending record to order (status = Pending, not counted yet)
  order.paymentRecords.push({
    amount,
    method,
    proofUrl: cleanProofUrl,
    receivedAt:  new Date(),
    receivedBy:  user._id,
    paymentId:   payment._id,
    status:      'Pending',
  });

  order.addTimelineEvent(
    'Payment Recorded',
    `₹${amount} via ${method} — awaiting manager verification. Payment ID: ${payment.paymentNumber}${extra > 1 ? `. ₹${extra} more than the order owed` : ''}`,
    user
  );

  await order.save({ session });

  return { payment, order };
};

// ─── Step 2: Verify a payment ─────────────────────────────────────────────────
/**
 * verifyPayment
 * Called by Sales Manager / Admin.
 *
 * @param {string} paymentId
 * @param {Object} user - req.user (verifier)
 */
const verifyPayment = async (paymentId, user) => {
  const payment = await Payment.findById(paymentId).populate('order');
  if (!payment) throw Object.assign(new Error('Payment not found.'), { statusCode: 404 });

  if (payment.status !== 'Pending') {
    throw Object.assign(
      new Error(`Payment is already ${payment.status}. Cannot re-verify.`),
      { statusCode: 422 }
    );
  }

  // Conflict of interest check
  if (payment.collectedBy.toString() === user._id.toString() && !['ADMIN', 'MD_CEO'].includes(user.role)) {
    throw Object.assign(
      new Error('You cannot verify a payment you collected. A manager must verify.'),
      { statusCode: 403, code: 'SELF_VERIFICATION_BLOCKED' }
    );
  }

  // Mark payment as verified. Atomic Pending -> Verified switch, so two people clicking
  // Verify at the same moment cannot both succeed.
  const verifiedAt = new Date();
  const claimed = await Payment.updateOne(
    { _id: payment._id, status: 'Pending' },
    { $set: { status: 'Verified', verifiedBy: user._id, verifiedAt } }
  );
  if (claimed.modifiedCount !== 1) {
    throw Object.assign(new Error('Payment was already handled by someone else.'), { statusCode: 409 });
  }
  payment.status     = 'Verified';
  payment.verifiedBy = user._id;
  payment.verifiedAt = verifiedAt;

  const order = await Order.findById(payment.order._id || payment.order);
  const wasWaiting = order?.status === 'Pending_Approval';
  if (order) {
    const record = order.paymentRecords.find(
      p => p.paymentId?.toString() === payment._id.toString()
    );
    if (record) {
      record.status     = 'Verified';
      record.verifiedBy = user._id;
      record.verifiedAt = new Date();
    }

    order.addTimelineEvent(
      'Payment Verified',
      `₹${payment.amount} via ${payment.method} verified by ${user.name}. Payment ID: ${payment.paymentNumber}`,
      user
    );

    // If order was pending approval and advance now sufficient → confirm it
    // (a client with old dues still needs approval, however much is paid)
    if (order.status === 'Pending_Approval' && !isHeld(order)) {
      const verifiedTotal = order.paymentRecords
        .filter(p => p.status === 'Verified')
        .reduce((s, p) => s + p.amount, 0);

      if (verifiedTotal >= order.grandTotal * 0.5) {
        order.status = 'Confirmed';
        order.verificationStatus = 'Pending';
        order.addTimelineEvent('Order Confirmed', 'Advance threshold met after payment verification. Awaiting Order Verification.', user);
      }
    }

    await order.save();
  }

  // Non-blocking domain event emission for Enterprise Communication Center
  eventBus.publish(domainEvents.PAYMENT_VERIFIED, {
    ...payment.toObject(),
    order: order ? order.toObject() : undefined
  }).catch(err => {
    console.error('[PaymentWorkflow] Error publishing PAYMENT_VERIFIED event:', err.message);
  });

  if (wasWaiting) require('../services/clientMessages.service').orderConfirmed(order);

  return { payment, order };
};

// ─── Step 3: Reject a payment ─────────────────────────────────────────────────
/**
 * rejectPayment
 * Called by Sales Manager / Admin when proof is invalid.
 *
 * @param {string} paymentId
 * @param {string} rejectionNote
 * @param {Object} user
 */
const rejectPayment = async (paymentId, rejectionNote, user) => {
  const payment = await Payment.findById(paymentId).populate('order');
  if (!payment) throw Object.assign(new Error('Payment not found.'), { statusCode: 404 });

  if (payment.status !== 'Pending') {
    throw Object.assign(new Error(`Payment is already ${payment.status}.`), { statusCode: 422 });
  }

  const rejectedAt = new Date();
  const note = typeof rejectionNote === 'string' && rejectionNote.trim() ? rejectionNote.trim() : 'Proof invalid or unclear.';
  const claimed = await Payment.updateOne(
    { _id: payment._id, status: 'Pending' },
    { $set: { status: 'Rejected', verifiedBy: user._id, verifiedAt: rejectedAt, rejectionNote: note } }
  );
  if (claimed.modifiedCount !== 1) {
    throw Object.assign(new Error('Payment was already handled by someone else.'), { statusCode: 409 });
  }
  payment.status        = 'Rejected';
  payment.verifiedBy    = user._id;
  payment.verifiedAt    = rejectedAt;
  payment.rejectionNote = note;

  // Update embedded record in order
  const order = await Order.findById(payment.order._id || payment.order);
  if (order) {
    const record = order.paymentRecords.find(
      p => p.paymentId?.toString() === payment._id.toString()
    );
    if (record) record.status = 'Rejected';

    order.addTimelineEvent(
      'Payment Rejected',
      `₹${payment.amount} rejected by ${user.name}. Reason: ${payment.rejectionNote}`,
      user
    );

    await order.save();
  }

  return { payment, order };
};

module.exports = { recordPayment, verifyPayment, rejectPayment };
