/** A Razorpay payment link made for an order. Its own id is the reference Razorpay sends back. */
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  openFor: { type: String }, // the order's id while this link can still be paid: one open link per order
  amount: { type: Number, required: true },
  amountPaid: { type: Number, default: 0 },
  status: { type: String, enum: ['creating', 'created', 'partially_paid', 'paid', 'expired', 'cancelled', 'failed'], default: 'creating' },
  plinkId: { type: String, default: '' },
  shortUrl: { type: String, default: '' },
  keyId: { type: String, default: '' },
  test: { type: Boolean, default: false },
  expiresAt: { type: Date },
  nextCheckAt: { type: Date, default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  createdByName: { type: String, default: '' },
}, { timestamps: true });

schema.index({ openFor: 1 }, { unique: true, partialFilterExpression: { openFor: { $type: 'string' } } });
schema.index({ order: 1, createdAt: -1 });
schema.index({ nextCheckAt: 1 });

module.exports = mongoose.models.PaymentLink || mongoose.model('PaymentLink', schema);
