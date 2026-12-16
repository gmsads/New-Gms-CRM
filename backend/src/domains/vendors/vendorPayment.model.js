const mongoose = require('mongoose');

const vendorPaymentSchema = new mongoose.Schema({
  vendor: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true },
  assignment: { type: mongoose.Schema.Types.ObjectId, ref: 'VendorAssignment' }, // Optional, can be bulk payment
  
  amount: { type: Number, required: true },
  // Advance / Partial / Full / Other are what the payment form offers.
  // Final, Milestone and Ad-hoc are kept so older records still load.
  paymentType: {
    type: String,
    enum: ['Advance', 'Partial', 'Full', 'Other', 'Final', 'Milestone', 'Ad-hoc'],
    default: 'Partial'
  },

  // The bank account, cash box or wallet the money was paid from
  bankAccount: { type: mongoose.Schema.Types.ObjectId, ref: 'BankAccount' },
  
  status: {
    type: String,
    enum: ['Pending', 'Partial', 'Paid', 'Overdue'],
    default: 'Pending'
  },
  
  paymentMethod: {
    type: String,
    enum: ['Bank Transfer', 'Cash', 'UPI', 'Cheque', 'Other']
  },
  
  transactionId: { type: String },
  paymentProofUrl: { type: String },
  
  dueDate: { type: Date },
  paidDate: { type: Date },
  
  notes: { type: String },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

const softDeletePlugin = require('../../utils/softDelete.plugin');
vendorPaymentSchema.plugin(softDeletePlugin);

vendorPaymentSchema.index({ vendor: 1, paidDate: 1 });
vendorPaymentSchema.index({ assignment: 1 });
vendorPaymentSchema.index({ bankAccount: 1, paidDate: 1 });

module.exports = mongoose.model('VendorPayment', vendorPaymentSchema);
