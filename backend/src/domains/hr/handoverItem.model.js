const mongoose = require('mongoose');

const ref = (model) => ({ type: mongoose.Schema.Types.ObjectId, ref: model });

/**
 * One piece of work that moved because its owner left, is away, or was moved off it.
 *   WITH_MANAGER  waiting for the manager to give it to someone
 *   SHARED        given to the person who does it now
 *   BACK          returned to the first owner
 *   CLOSED        finished, or moved from another screen
 */
const schema = new mongoose.Schema({
  owner: { ...ref('User'), required: true },   // whose work it was
  holder: { ...ref('User'), default: null },   // who has it now (null: a design job waiting for a designer)
  manager: { ...ref('User'), required: true }, // who has to share it out
  kind: { type: String, required: true },
  lane: { type: String, required: true },
  record: { type: mongoose.Schema.Types.ObjectId, required: true },
  line: { type: Number, default: null },       // which order line
  wasEmpty: { type: Boolean, default: false }, // the field held nothing before: the owner had it as seller or creator
  client: { type: String, required: true },    // groups everything of one client
  clientName: { type: String, required: true },
  label: { type: String, required: true },
  detail: { type: String, default: '' },
  dueAt: { type: Date, default: null },
  reason: { type: String, enum: ['EXIT', 'LENT', 'MOVED'], required: true },
  state: { type: String, enum: ['WITH_MANAGER', 'SHARED', 'BACK', 'CLOSED'], default: 'WITH_MANAGER' },
  log: { type: [{ _id: false, at: Date, by: ref('User'), from: ref('User'), to: ref('User') }], default: [] },
}, { timestamps: true });

schema.index({ manager: 1, state: 1 });
schema.index({ owner: 1, state: 1 });
schema.index({ record: 1, kind: 1 });

module.exports = mongoose.models.HandoverItem || mongoose.model('HandoverItem', schema);
