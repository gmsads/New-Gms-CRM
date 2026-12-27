const mongoose = require('mongoose');
const { ObjectId, Mixed } = mongoose.Schema.Types;

// One month of salaries. While DRAFT the figures are worked out live; sending it for approval freezes them in `rows`.
const run = new mongoose.Schema({
  month: { type: String, required: true, unique: true }, // 'YYYY-MM'
  status: { type: String, enum: ['DRAFT', 'SENT', 'APPROVED', 'PAID'], default: 'DRAFT' },
  rows: { type: [Mixed], default: [] },
  totals: { type: Mixed },
  settings: { type: Mixed },
  sentBy: { type: ObjectId, ref: 'User' }, sentAt: Date,
  approvedBy: { type: ObjectId, ref: 'User' }, approvedAt: Date,
  backNote: { type: String },
  log: [{ _id: false, action: String, by: { type: ObjectId, ref: 'User' }, at: { type: Date, default: Date.now }, note: String }],
}, { timestamps: true });

// What HR settled by hand for one person in one month.
const change = new mongoose.Schema({
  month: { type: String, required: true },
  employee: { type: ObjectId, ref: 'User', required: true },
  days: { type: [{ _id: false, date: String, as: String, reason: String, by: { type: ObjectId, ref: 'User' }, at: { type: Date, default: Date.now } }], default: [] },
  overtimeHours: { type: Number, default: 0 },
  tds: { type: Number, default: 0 },
  lastDay: { type: String },
  leaveOut: { type: Boolean, default: false },
  leaveOutReason: { type: String },
}, { timestamps: true });
change.index({ month: 1, employee: 1 }, { unique: true });

module.exports = {
  PayrollRun: mongoose.model('PayrollRun', run),
  PayrollChange: mongoose.model('PayrollChange', change),
};
