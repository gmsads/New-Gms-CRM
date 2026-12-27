const mongoose = require('mongoose');
const O = mongoose.Schema.Types.ObjectId;
const schema = new mongoose.Schema({
  order: { type: O, ref: 'Order', required: true },
  receipt: { type: O, required: true },
  // Reserve each receipt while a request is pending or approved. A rejection or withdrawal releases it.
  receiptKey: { type: String, unique: true, sparse: true },
  orderNumber: String,
  amountPaise: { type: Number, required: true, min: 1 },
  receiptAmountPaise: { type: Number, required: true, min: 1 },
  reason: { type: String, required: true, maxlength: 500 },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'], default: 'PENDING' },
  requestedBy: { type: O, ref: 'User', required: true },
  decidedBy: { type: O, ref: 'User' },
  decidedAt: Date,
  decisionNote: { type: String, maxlength: 500 }
}, { timestamps: true });
schema.index({ createdAt: -1 });
module.exports = mongoose.models.RefundCase || mongoose.model('RefundCase', schema);
