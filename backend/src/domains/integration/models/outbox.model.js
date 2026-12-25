/** Everything the CRM sends to a connected service, saved before it goes so nothing is lost. Kept for 90 days. */
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  target: { type: String, required: true }, // OUTPERO or custom:<id>
  key: { type: String, required: true }, // the same event never goes to the same place twice
  event: { type: String, required: true },
  data: { type: mongoose.Schema.Types.Mixed, default: {} },
  // unsure: it may have arrived, so it is not sent again by itself
  status: { type: String, enum: ['new', 'sending', 'retry', 'sent', 'failed', 'unsure', 'skipped'], default: 'new' },
  http: { type: Number, default: null },
  reply: { type: String, default: '' },
  why: { type: String, default: '' },
  tries: { type: Number, default: 0 },
  nextTryAt: { type: Date, default: Date.now },
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null },
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  byName: { type: String, default: '' },
}, { timestamps: true, minimize: false });

schema.index({ target: 1, key: 1 }, { unique: true });
schema.index({ status: 1, nextTryAt: 1 });
schema.index({ target: 1, createdAt: -1 });
schema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 86400 });

module.exports = mongoose.models.IntegrationOutbox || mongoose.model('IntegrationOutbox', schema);
