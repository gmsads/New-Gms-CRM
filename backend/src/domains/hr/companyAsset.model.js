const mongoose = require('mongoose');

const person = { type: mongoose.Schema.Types.ObjectId, ref: 'User' };

/** Something the company owns and gives to staff: a laptop, a SIM, an ID card. */
const schema = new mongoose.Schema({
  type: { type: String, required: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  serial: { type: String, trim: true, maxlength: 80, default: '' }, // serial, IMEI, SIM or card number
  value: { type: Number, min: 0, default: 0 },
  note: { type: String, maxlength: 300, default: '' },
  status: { type: String, enum: ['IN_STOCK', 'GIVEN', 'LOST', 'RETIRED'], default: 'IN_STOCK' },
  holder: { ...person, default: null },
  givenOn: { type: Date, default: null },
  condition: { type: String, default: 'Good' },
  history: { type: [{ _id: false, at: Date, by: person, action: String, person, condition: String, note: String }], default: [] },
  // What someone owes for damage or loss. Accounts settles it; HR only records it.
  charges: { type: [{
    person: { ...person, required: true }, amount: { type: Number, required: true, min: 1 }, reason: String,
    status: { type: String, enum: ['DUE', 'PAID', 'SALARY', 'WAIVED'], default: 'DUE' },
    at: Date, by: person, settledAt: Date, settledBy: person, note: String,
    cashEntry: { type: mongoose.Schema.Types.ObjectId, ref: 'CashEntry' }, compensation: { type: mongoose.Schema.Types.ObjectId, ref: 'Compensation' },
  }], default: [] },
  createdBy: person,
}, { timestamps: true });
schema.index({ holder: 1, status: 1 });
schema.index({ 'charges.person': 1, 'charges.status': 1 });
// The same serial number cannot be entered twice.
schema.index({ type: 1, serial: 1 }, { unique: true, partialFilterExpression: { serial: { $gt: '' } } });

schema.statics.TYPES = ['Laptop', 'Desktop', 'Phone', 'SIM card', 'ID card', 'Access card', 'Keys', 'Vehicle', 'Uniform', 'Tools', 'Other'];
schema.statics.CONDITIONS = ['New', 'Good', 'Worn', 'Damaged'];

module.exports = mongoose.models.CompanyAsset || mongoose.model('CompanyAsset', schema);
