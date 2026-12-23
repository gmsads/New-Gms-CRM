const mongoose = require('mongoose');

const ref = (model) => ({ type: mongoose.Schema.Types.ObjectId, ref: model });

/** One WhatsApp chat per phone number. */
const conversationSchema = new mongoose.Schema({
  phone: { type: String, required: true, unique: true }, // digits with country code, as Meta sends it
  tail: { type: String, index: true },                    // last 10 digits, to match CRM records
  name: String,                                           // from the CRM, else the WhatsApp profile
  kind: { type: String, enum: ['client', 'prospect', 'vendor', 'unknown'], default: 'unknown' },
  client: ref('Client'),
  prospect: ref('Prospect'),
  vendor: ref('Vendor'),

  assignedTo: { ...ref('User'), default: null },
  assignedByHand: { type: Boolean, default: false }, // a manager chose, so don't follow the client record

  lastMessageAt: { type: Date, default: Date.now },
  lastText: String,
  lastFrom: { type: String, enum: ['in', 'out'] },
  lastInboundAt: Date, // WhatsApp allows free replies for 24 hours after this

  // 'person': someone on the team is handling it, so nothing automatic goes out
  mode: { type: String, enum: ['auto', 'person'], default: 'auto' },
  personAt: Date,
  needsReply: { type: Boolean, default: false },
  why: String, // why it needs a person

  replyDueAt: Date, // an automatic reply is waiting to be written
  replyJob: String, // which worker is writing it; a new message or a person taking over clears it
  replyTries: { type: Number, default: 0 },

  stoppedAt: { type: Date, default: null }, // the client sent STOP
}, { timestamps: true });

conversationSchema.index({ lastMessageAt: -1 });
conversationSchema.index({ assignedTo: 1, lastMessageAt: -1 });
conversationSchema.index({ needsReply: 1, assignedTo: 1 });
conversationSchema.index({ replyDueAt: 1 }, { partialFilterExpression: { replyDueAt: { $type: 'date' } } });

module.exports = mongoose.models.WhatsAppConversation || mongoose.model('WhatsAppConversation', conversationSchema);
