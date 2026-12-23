const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'WhatsAppConversation', required: true },
  waId: String, // Meta's id. Unique, so a message Meta delivers twice is kept once
  by: { type: String, enum: ['client', 'ai', 'menu', 'staff'], required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  type: { type: String, default: 'text' },
  text: { type: String, default: '' },
  buttonId: String,
  buttons: { type: [String], default: undefined }, // titles sent with the message
  media: { type: new mongoose.Schema({ id: String, mime: String, name: String }, { _id: false }), default: undefined },
  status: { type: String, enum: ['received', 'sending', 'sent', 'delivered', 'read', 'failed'], required: true },
  error: String,
  applied: Boolean, // incoming: the chat was updated for it
  at: { type: Date, required: true },
}, { timestamps: true });

messageSchema.index({ waId: 1 }, { unique: true, partialFilterExpression: { waId: { $type: 'string' } } });
messageSchema.index({ conversation: 1, at: -1 });
messageSchema.index({ by: 1, at: -1 }); // daily limits

module.exports = mongoose.models.WhatsAppMessage || mongoose.model('WhatsAppMessage', messageSchema);
