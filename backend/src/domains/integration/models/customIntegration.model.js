/** A service the admin connected without us building it in: what to send it, and what it may send us. */
const mongoose = require('mongoose');

const pair = new mongoose.Schema({ key: String, value: String, secret: Boolean }, { _id: false });

const schema = new mongoose.Schema({
  name: { type: String, required: true },
  preset: { type: String, default: '' },
  colour: { type: String, default: 'blue' },
  note: { type: String, default: '' },
  isActive: { type: Boolean, default: true },
  send: {
    on: { type: Boolean, default: false },
    events: [String],
    method: { type: String, default: 'POST' },
    url: { type: String, default: '' }, // encrypted: addresses like Slack's are keys in themselves
    format: { type: String, default: 'json' },
    auth: { type: { type: String, default: 'none' }, name: { type: String, default: '' }, value: { type: String, default: '' } }, // value is encrypted
    headers: [pair], // values are encrypted
    fields: [pair], // secret values are encrypted
    once: { type: Boolean, default: false }, // never risk sending twice, for services that ring people or cost money
  },
  receive: {
    on: { type: Boolean, default: false },
    secret: { type: String, default: '' }, // encrypted
    map: { type: mongoose.Schema.Types.Mixed, default: {} }, // { phone: 'contact.mobile' }
  },
  state: { type: mongoose.Schema.Types.Mixed, default: {} },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true, minimize: false });

module.exports = mongoose.models.CustomIntegration || mongoose.model('CustomIntegration', schema);
