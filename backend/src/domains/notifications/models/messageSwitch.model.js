// On/off for each automatic WhatsApp message. Kept apart from the WhatsApp login details,
// so removing or changing the login never changes what is switched on.
const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  event: { type: String, required: true, unique: true },
  enabled: { type: Boolean, default: false },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

module.exports = mongoose.models.MessageSwitch || mongoose.model('MessageSwitch', schema);
