const mongoose = require('mongoose');

// Monthly salary of one person from a given month on. Old months keep the salary they had.
const schema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  amount: { type: Number, required: true, min: 1 },
  fromMonth: { type: String, required: true }, // 'YYYY-MM'
  reason: { type: String },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING' },
  proposedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  decidedAt: { type: Date },
  note: { type: String },
}, { timestamps: true });
schema.index({ employee: 1, status: 1, fromMonth: -1 });

module.exports = mongoose.model('SalaryRecord', schema);
