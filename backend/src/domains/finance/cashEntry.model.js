const mongoose = require('mongoose');

/**
 * One line in the cash book: money that left or came into one of the company's accounts
 * (cash box, bank, UPI) for something other than a client order or a vendor bill.
 *   Expense         – office spending (rent, fuel, tea, repairs…)            money out
 *   Credit given    – money lent or advanced to someone (staff, a partner…)   money out
 *   Credit returned – that money coming back                                   money in
 *   Other income    – money in that isn't a client order payment              money in
 *   Transfer        – moving money between our own accounts (cash to bank)    out of one, into another
 * Client order payments and vendor payments are already recorded elsewhere and are added
 * to the balances by the cash book service; they are not entered here.
 */
const KINDS = ['Expense', 'Credit given', 'Credit returned', 'Other income', 'Transfer'];
const OUT_KINDS = ['Expense', 'Credit given'];
const IN_KINDS = ['Credit returned', 'Other income'];
const EXPENSE_CATEGORIES = [
  'Rent', 'Salaries & wages', 'Staff advance', 'Fuel & travel', 'Tea, food & snacks', 'Office supplies',
  'Electricity', 'Internet & phone', 'Repairs & maintenance', 'Printing material', 'Transport & delivery',
  'Marketing & ads', 'Taxes & fees', 'Bank charges', 'Other',
];

const cashEntrySchema = new mongoose.Schema({
  date: { type: Date, required: true, index: true },
  kind: { type: String, enum: KINDS, required: true },
  category: { type: String, trim: true, maxlength: 60 },
  amount: { type: Number, required: true, min: 0.01 },
  account: { type: mongoose.Schema.Types.ObjectId, ref: 'BankAccount', required: true },
  toAccount: { type: mongoose.Schema.Types.ObjectId, ref: 'BankAccount' }, // Transfer only
  party: { type: String, trim: true, maxlength: 120 }, // paid to / given to / received from
  method: { type: String, enum: ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Card', 'Other'], default: 'Cash' },
  note: { type: String, trim: true, maxlength: 500 },
  // Written by payroll (salaries paid, an advance given): undone there, not removed in the cash book.
  source: { type: String, enum: ['PAYROLL', 'ADVANCE', 'ASSET'] },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

const softDeletePlugin = require('../../utils/softDelete.plugin');
cashEntrySchema.plugin(softDeletePlugin);

cashEntrySchema.statics.KINDS = KINDS;
cashEntrySchema.statics.OUT_KINDS = OUT_KINDS;
cashEntrySchema.statics.IN_KINDS = IN_KINDS;
cashEntrySchema.statics.EXPENSE_CATEGORIES = EXPENSE_CATEGORIES;

module.exports = mongoose.model('CashEntry', cashEntrySchema);
