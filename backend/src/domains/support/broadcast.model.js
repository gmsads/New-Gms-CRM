// A notice sent by a manager to a group of people. Each recipient also gets a
// Notification row; this record is the sender's history of what went out.
const mongoose = require('mongoose');

const broadcastSchema = new mongoose.Schema({
  sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  message: { type: String, required: true, trim: true, maxlength: 2000 },
  priority: { type: String, enum: ['Normal', 'Important'], default: 'Normal' },
  audience: {
    type: { type: String, enum: ['all', 'roles', 'departments', 'people'], required: true },
    values: [String],
    label: String,
  },
  recipientCount: { type: Number, default: 0 },
}, { timestamps: true });

module.exports = mongoose.models.Broadcast || mongoose.model('Broadcast', broadcastSchema);
