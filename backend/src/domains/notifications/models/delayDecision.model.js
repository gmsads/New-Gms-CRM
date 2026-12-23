// What a manager decided about telling a client that their order is late.
// Whether a job is late is read from the job itself; this only keeps the decision.
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  delayedAt: { type: Date, required: true }, // the newest delay this decision covers
  decision: { type: String, enum: ['Approved', 'Dismissed'], required: true },
  messaged: { type: Boolean, default: false }, // false: only the tracking page was updated
  newDate: { type: Date },
  decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

// Two managers tapping together: only the first one counts.
schema.index({ order: 1, delayedAt: 1 }, { unique: true });

module.exports = mongoose.models.DelayDecision || mongoose.model('DelayDecision', schema);
