const mongoose = require('mongoose');

const finiteAmount = { validator: Number.isFinite, message: 'Amount must be finite.' };
const nonnegativeAmount = (required = false, defaultValue = undefined) => ({
  type: Number, min: 0, required, validate: finiteAmount,
  ...(defaultValue !== undefined ? { default: defaultValue } : {}),
});

const payslipSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    month: { type: Number, required: true, min: 1, max: 12, validate: Number.isInteger },
    year: { type: Number, required: true, min: 1000, max: 9999, validate: Number.isInteger },
    basicSalary: nonnegativeAmount(true, 0),
    allowances: nonnegativeAmount(false, 0),
    incentives: nonnegativeAmount(false, 0),
    salesCommission: nonnegativeAmount(false, 0),
    bonus: nonnegativeAmount(false, 0),
    deductions: nonnegativeAmount(false, 0),
    grossEarnings: nonnegativeAmount(true),
    // Do not impose a new rule on negative net pay; company payroll rules still need approval.
    netPay: { type: Number, required: true, validate: finiteAmount },
    status: {
      type: String,
      enum: ['DRAFT', 'GENERATED', 'EMAILED'],
      default: 'GENERATED',
    },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Payslip', payslipSchema);
