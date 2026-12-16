const mongoose = require('mongoose');

// A company branch: where it is, how big its attendance fence is, and when the day starts.
const branchSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    code: { type: String, trim: true, uppercase: true, maxlength: 12 },
    address: { type: String, trim: true, maxlength: 300 },
    city: { type: String, trim: true, maxlength: 60 },
    location: {
      lat: { type: Number, required: true, min: -90, max: 90 },
      lng: { type: Number, required: true, min: -180, max: 180 },
    },
    // Check-in is allowed within this distance of the location.
    radiusMeters: { type: Number, default: 200, min: 50, max: 2000 },
    // Local start of the working day ("HH:MM") and how many minutes after it still count as on time.
    startTime: { type: String, default: '09:30', match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    graceMinutes: { type: Number, default: 15, min: 0, max: 120 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

branchSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

module.exports = mongoose.models.Branch || mongoose.model('Branch', branchSchema);
