const mongoose = require('mongoose');

// One document (key 'main'): how salaries are worked out. Only Admin / MD change it; HR keeps the holiday list.
const schema = new mongoose.Schema({
  key: { type: String, default: 'main', unique: true },
  weeklyOffs: { type: [{ type: Number, min: 0, max: 6 }], default: [0] }, // 0 = Sunday
  dayBasis: { type: String, enum: ['CALENDAR', 'WORKING'], default: 'CALENDAR' }, // one day's pay = salary / days in month, or / working days
  holidays: { type: [{ _id: false, date: String, name: String }], default: [] },
  lateFine: { type: Number, default: 0, min: 0 }, // rupees per late day; 0 = late days are only shown
  lateFree: { type: Number, default: 0, min: 0 }, // late days in a month before the fine starts
  overtime: {
    mode: { type: String, enum: ['OFF', 'FIXED', 'TIMES'], default: 'OFF' },
    rate: { type: Number, default: 0, min: 0 }, // rupees an hour, or times the hourly pay
    hoursPerDay: { type: Number, default: 8, min: 1, max: 24 },
  },
  // Off until the company's accountant gives the rates. No rate is filled in for the user on purpose.
  pf: {
    on: { type: Boolean, default: false }, employeePct: { type: Number, default: 0 }, employerPct: { type: Number, default: 0 },
    wagePct: { type: Number, default: 100 }, wageLimit: { type: Number, default: 0 },
  },
  esi: {
    on: { type: Boolean, default: false }, employeePct: { type: Number, default: 0 }, employerPct: { type: Number, default: 0 },
    salaryLimit: { type: Number, default: 0 },
  },
  pt: { on: { type: Boolean, default: false }, slabs: { type: [{ _id: false, above: Number, amount: Number }], default: [] } },
  skip: { // people each one does not apply to
    pf: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    esi: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    pt: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.model('PayrollSettings', schema);
