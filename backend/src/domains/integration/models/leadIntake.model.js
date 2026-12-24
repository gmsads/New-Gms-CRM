/**
 * Every enquiry that arrives from outside, saved exactly as it came before anything else
 * happens to it. Nothing is lost if a company changes its format: the row stays here as
 * "check" and an admin can read it.
 */
const mongoose = require('mongoose');

const STATUSES = ['new', 'retry', 'added', 'repeat', 'check', 'test', 'paused'];

const schema = new mongoose.Schema({
  provider: { type: String, required: true },
  externalId: { type: String, required: true }, // the sender's own id, so the same enquiry sent twice counts once
  raw: { type: String, default: '' },
  status: { type: String, enum: STATUSES, default: 'new' },
  why: { type: String, default: '' },
  name: { type: String, default: '' },
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null },
  tries: { type: Number, default: 0 },
  nextTryAt: { type: Date, default: null },
}, { timestamps: true });

schema.index({ provider: 1, externalId: 1 }, { unique: true });
schema.index({ provider: 1, createdAt: -1 });
schema.index({ status: 1, nextTryAt: 1 });

module.exports = mongoose.models.LeadIntake || mongoose.model('LeadIntake', schema);
