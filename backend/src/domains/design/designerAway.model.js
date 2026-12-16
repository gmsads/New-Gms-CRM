const mongoose = require('mongoose');

// A day a designer gets no new design jobs (leave, training, sick, field visit...).
const designerAwaySchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  date: { type: String, required: true }, // YYYY-MM-DD, company time
  reason: { type: String, default: 'Away', maxlength: 120 },
  setBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

designerAwaySchema.index({ user: 1, date: 1 }, { unique: true });
designerAwaySchema.index({ date: 1 });

module.exports = mongoose.models.DesignerAway || mongoose.model('DesignerAway', designerAwaySchema);
