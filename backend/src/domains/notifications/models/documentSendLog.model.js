const mongoose = require('mongoose');

// One row per attempt to send a quotation or invoice to a client on one channel.
const documentSendLogSchema = new mongoose.Schema({
  docType: { type: String, enum: ['quotation', 'invoice'], required: true },
  docId: { type: mongoose.Schema.Types.ObjectId, required: true },
  docNumber: { type: String },
  channel: { type: String, enum: ['EMAIL', 'WHATSAPP', 'SMS'], required: true },
  sentTo: { type: String, required: true },
  status: { type: String, enum: ['SENT', 'FAILED'], required: true },
  error: { type: String },
  providerMessageId: { type: String },
  sentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

documentSendLogSchema.index({ docType: 1, docId: 1, createdAt: -1 });

module.exports = mongoose.model('DocumentSendLog', documentSendLogSchema);
