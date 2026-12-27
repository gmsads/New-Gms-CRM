const mongoose = require('mongoose');

const payslipSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    month: { type: Number, required: true }, // 1-12
    year: { type: Number, required: true },
    basicSalary: { type: Number, required: true, default: 0 },
    allowances: { type: Number, default: 0 },
    incentives: { type: Number, default: 0 },
    salesCommission: { type: Number, default: 0 },
    bonus: { type: Number, default: 0 },
    deductions: { type: Number, default: 0 },
    grossEarnings: { type: Number, required: true },
    netPay: { type: Number, required: true },
    status: {
      type: String,
      enum: ['DRAFT', 'GENERATED', 'EMAILED', 'APPROVED', 'PAID'],
      default: 'GENERATED',
    },
    // Set on payslips made by an approved payroll month (older hand-typed ones have none of these).
    run: { type: mongoose.Schema.Types.ObjectId, ref: 'PayrollRun' },
    monthKey: { type: String }, // 'YYYY-MM'
    detail: { type: mongoose.Schema.Types.Mixed }, // the frozen row: days, cuts, additions, deductions
    paidAt: { type: Date, default: null },
    paidOn: { type: Date },
    batch: { type: mongoose.Schema.Types.ObjectId }, // the payment it was part of
    payMethod: { type: String },
    payAccount: { type: mongoose.Schema.Types.ObjectId, ref: 'BankAccount' },
    cashEntry: { type: mongoose.Schema.Types.ObjectId, ref: 'CashEntry' },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

// One payroll payslip per person per month.
payslipSchema.index({ employee: 1, monthKey: 1 }, { unique: true, partialFilterExpression: { run: { $exists: true } } });

module.exports = mongoose.model('Payslip', payslipSchema);
