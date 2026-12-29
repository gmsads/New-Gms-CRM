const mongoose = require('mongoose');

// Money given to a staff member before payday and taken back from later salaries.
// HR asks, Admin / MD approves, Accounts gives it (that writes the cash book entry).
const schema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  amount: { type: Number, required: true, min: 1 },
  monthly: { type: Number, required: true, min: 1 }, // taken from each salary
  startMonth: { type: String, required: true },      // first salary it is taken from
  reason: { type: String },
  status: { type: String, enum: ['PENDING', 'APPROVED', 'GIVEN', 'REJECTED'], default: 'PENDING' },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  decidedAt: { type: Date },
  note: { type: String },
  givenBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  givenAt: { type: Date },
  cashEntry: { type: mongoose.Schema.Types.ObjectId, ref: 'CashEntry' },
  // Taken back from a salary (month 'YYYY-MM'), or month 'RETURNED': paid back in money, or written off by Admin.
  recovered: { type: [{ _id: false, month: String, amount: Number, ref: mongoose.Schema.Types.ObjectId, at: Date, by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, writtenOff: Boolean, note: String, cashEntry: { type: mongoose.Schema.Types.ObjectId, ref: 'CashEntry' } }], default: [] },
}, { timestamps: true });
schema.index({ employee: 1, status: 1 });

module.exports = mongoose.model('SalaryAdvance', schema);
