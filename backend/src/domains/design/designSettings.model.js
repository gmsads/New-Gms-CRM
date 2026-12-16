const mongoose = require('mongoose');

// One document (key 'main') holding how new design jobs reach designers.
const designSettingsSchema = new mongoose.Schema({
  key: { type: String, default: 'main', unique: true },

  // When on, every verified order is given to a designer straight away.
  autoAssign: { type: Boolean, default: true },
  // TURNS: designers take turns. LEAST_BUSY: whoever has the fewest hours of open work.
  mode: { type: String, enum: ['TURNS', 'LEAST_BUSY'], default: 'TURNS' },
  // A client who already has a designer keeps that designer for new designs.
  keepClientTogether: { type: Boolean, default: true },

  // Expected time per design size, in minutes.
  sizeMinutes: {
    Simple: { type: Number, default: 60 },
    Medium: { type: Number, default: 180 },
    Complex: { type: Number, default: 480 },
  },
  // Working hours used to count time spent designing (nights and Sundays don't count).
  workStart: { type: String, default: '09:30' },
  workEnd: { type: String, default: '18:30' },
  workDays: { type: [Number], default: [1, 2, 3, 4, 5, 6] }, // 0 = Sunday
  tzOffsetMinutes: { type: Number, default: 330 }, // India

  // Designers who may also manage assignments (design leads).
  leads: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],

  lastTurn: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.models.DesignSettings || mongoose.model('DesignSettings', designSettingsSchema);
