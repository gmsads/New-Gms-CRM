const mongoose = require('mongoose');

/**
 * A place the company's money is kept: a bank account, the cash box, or a UPI wallet.
 * Vendor payments say which account they were paid from, so each account shows
 * how much has gone out of it.
 */
const ACCOUNT_TYPES = ['Bank', 'Cash', 'UPI / Wallet'];

const bankAccountSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 }, // e.g. "HDFC Current"
  type: { type: String, enum: ACCOUNT_TYPES, default: 'Bank' },

  bankName: { type: String, trim: true },
  accountHolder: { type: String, trim: true },
  accountNumber: { type: String, trim: true },
  ifsc: { type: String, trim: true, uppercase: true },
  branchName: { type: String, trim: true },
  upiId: { type: String, trim: true },

  openingBalance: { type: Number, default: 0 },
  openingDate: { type: Date },

  isActive: { type: Boolean, default: true },
  notes: { type: String, trim: true, maxlength: 500 },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

const softDeletePlugin = require('../../utils/softDelete.plugin');
bankAccountSchema.plugin(softDeletePlugin);

bankAccountSchema.statics.TYPES = ACCOUNT_TYPES;

module.exports = mongoose.model('BankAccount', bankAccountSchema);
