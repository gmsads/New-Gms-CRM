/** Razorpay payment links on an order. Who may use them is decided in order.routes. */
const mongoose = require('mongoose');
const Order = require('../../domains/orders/order.model');
const PaymentLink = require('../../domains/integration/models/paymentLink.model');
const razorpay = require('../../domains/integration/razorpay.service');

const wrap = (fn) => async (req, res) => {
  try {
    const order = mongoose.isValidObjectId(req.params.id) && await Order.findOne({ _id: req.params.id, isDeleted: { $ne: true } }).select('orderNumber status grandTotal totalPaid settledAmount clientSnapshot paymentRecords').lean();
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    let link = null;
    if (req.params.linkId) {
      link = mongoose.isValidObjectId(req.params.linkId) && await PaymentLink.findOne({ _id: req.params.linkId, order: order._id }).lean();
      if (!link) return res.status(404).json({ success: false, message: 'Link not found.' });
    }
    return await fn(req, res, order, link);
  } catch (err) {
    if (!err.statusCode) console.error('[Razorpay]', err);
    return res.status(err.statusCode || 500).json({ success: false, message: err.statusCode ? err.message : 'Something went wrong. Try again.' });
  }
};

async function state(order) {
  const doc = await razorpay.find();
  const waiting = (order.paymentRecords || []).filter((p) => p.status === 'Pending').reduce((s, p) => s + p.amount, 0);
  const due = Math.max(0, Math.round(((order.grandTotal || 0) - (order.totalPaid || 0) - (order.settledAmount || 0)) * 100) / 100);
  return { ready: razorpay.isReady(doc) && order.status !== 'Cancelled', test: razorpay.isTest(doc?.config?.keyId), due, suggested: Math.max(0, Math.round((due - waiting) * 100) / 100), links: await razorpay.listLinks(order._id) };
}

exports.list = wrap(async (req, res, order) => res.json({ success: true, data: await state(order) }));
exports.create = wrap(async (req, res, order) => {
  await razorpay.createLink(order, req.body?.amount, req.user);
  res.status(201).json({ success: true, data: await state(order) });
});
const after = async (req, res) => {
  const order = await Order.findById(req.params.id).select('orderNumber status grandTotal totalPaid settledAmount clientSnapshot paymentRecords').lean();
  res.json({ success: true, data: await state(order) });
};
exports.check = wrap(async (req, res, order, link) => { await razorpay.refresh(link); await after(req, res); });
exports.cancel = wrap(async (req, res, order, link) => { await razorpay.cancelLink(link); await after(req, res); });
