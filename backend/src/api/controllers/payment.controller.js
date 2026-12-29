const Payment = require('../../domains/payments/payment.model');
const { recordPayment, verifyPayment, rejectPayment } = require('../../workflows/payment.workflow');
const { getAccessibleUserIds } = require('../../utils/team.helper');
const { createAuditLog } = require('../../guards/audit.helper');

const logDecision = (action, payment, order, req) => createAuditLog({
  action, performedBy: req.user, req,
  newValue: { orderNumber: order?.orderNumber, paymentNumber: payment.paymentNumber, amount: payment.amount },
});

// ── GET /api/payments ─────────────────────────────────────────────────────────
exports.list = async (req, res) => {
  try {
    const { status, orderId, collectedBy } = req.query;
    const filter = {};

    if (status)      filter.status      = status;
    if (orderId)     filter.order       = orderId;
    if (collectedBy) filter.collectedBy = collectedBy;

    if (req.user.role === 'SALES_EXEC' || req.user.role === 'SR_SALES_EXEC' || req.user.role === 'FIELD_EXEC') {
      filter.collectedBy = new mongoose.Types.ObjectId(req.user._id);
    }

    const payments = await Payment.find(filter)
      .populate('order', 'orderNumber clientSnapshot grandTotal status')
      .populate('collectedBy', 'name role')
      .populate('verifiedBy', 'name role')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, count: payments.length, data: payments });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── POST /api/payments ────────────────────────────────────────────────────────
exports.create = async (req, res) => {
  try {
    const { payment, order } = await recordPayment(req.body, req.user);
    res.status(201).json({
      success: true,
      message: `Payment ${payment.paymentNumber} recorded. Awaiting manager verification.`,
      data: { payment, order },
    });
  } catch (err) {
    res.status(err.statusCode || 400).json({
      success: false,
      message: err.message,
      code: err.code,
      data: err.data,
    });
  }
};

// ── POST /api/payments/:id/verify ─────────────────────────────────────────────
exports.verify = async (req, res) => {
  try {
    const { payment, order } = await verifyPayment(req.params.id, req.user);
    await logDecision('PAYMENT_VERIFIED', payment, order, req);
    res.json({
      success: true,
      message: `Payment ${payment.paymentNumber} verified successfully.`,
      data: { payment, order },
    });
  } catch (err) {
    res.status(err.statusCode || 400).json({
      success: false,
      message: err.message,
      code: err.code,
    });
  }
};

// ── POST /api/payments/:id/reject ─────────────────────────────────────────────
exports.reject = async (req, res) => {
  try {
    const { rejectionNote } = req.body;
    const { payment, order } = await rejectPayment(req.params.id, rejectionNote, req.user);
    await logDecision('PAYMENT_REJECTED', payment, order, req);
    res.json({
      success: true,
      message: `Payment ${payment.paymentNumber} rejected.`,
      data: { payment, order },
    });
  } catch (err) {
    res.status(err.statusCode || 400).json({
      success: false,
      message: err.message,
    });
  }
};

// ── GET /api/payments/:id ─────────────────────────────────────────────────────
exports.getOne = async (req, res) => {
  try {
    const payment = await Payment.findById(req.params.id)
      .populate('order', 'orderNumber clientSnapshot grandTotal status')
      .populate('collectedBy', 'name role phone')
      .populate('verifiedBy', 'name role');

    if (!payment) return res.status(404).json({ success: false, message: 'Payment not found.' });

    // Executives see only payments they collected (same rule as the list); sales managers see
    // their team's. Everyone else allowed by the route (accounts, admin) sees all.
    const collector = String(payment.collectedBy?._id || payment.collectedBy || '');
    if (['SALES_EXEC', 'SR_SALES_EXEC', 'FIELD_EXEC'].includes(req.user.role)) {
      if (collector !== String(req.user._id)) return res.status(403).json({ success: false, message: 'You can only open payments you collected.' });
    } else if (['SALES_MANAGER', 'SR_SALES_MANAGER'].includes(req.user.role)) {
      const allowed = await getAccessibleUserIds(req.user);
      if (allowed && !allowed.includes(collector)) return res.status(403).json({ success: false, message: 'This payment belongs to someone outside your team.' });
    }
    res.json({ success: true, data: payment });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ── GET /api/payments/pending ─────────────────────────────────────────────────
exports.pendingVerification = async (req, res) => {
  try {
    const filter = { status: 'Pending' };
    
    // Sales exec only sees their own pending payments
    if (req.user.role === 'SALES_EXEC' || req.user.role === 'SR_SALES_EXEC' || req.user.role === 'FIELD_EXEC') {
      filter.collectedBy = new mongoose.Types.ObjectId(req.user._id);
    }

    const payments = await Payment.find(filter)
      .populate('order', 'orderNumber clientSnapshot grandTotal')
      .populate('collectedBy', 'name role')
      .sort({ createdAt: -1 })
      .lean();

    res.json({ success: true, count: payments.length, data: payments });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

const mongoose = require('mongoose');
