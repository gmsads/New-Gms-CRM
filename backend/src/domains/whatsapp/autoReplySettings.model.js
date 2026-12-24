const mongoose = require('mongoose');

/** One record. Keys are encrypted and left out of every normal read. */
const settingsSchema = new mongoose.Schema({
  key: { type: String, default: 'main', unique: true },
  menuOn: { type: Boolean, default: false },
  aiOn: { type: Boolean, default: false },
  provider: { type: String, enum: ['claude', 'openai'], default: 'claude' },
  claudeModel: String,
  openaiModel: String,
  claudeKey: { type: String, select: false },
  openaiKey: { type: String, select: false },
  facts: { type: String, default: '' }, // what the AI may tell clients about the business
  perChatPerDay: { type: Number, default: 20 },
  aiPerDay: { type: Number, default: 300 },
  aiDay: String, // today's count of AI requests, answered or not: each one costs money
  aiUsed: Number,
  lastProblem: { type: new mongoose.Schema({ at: Date, text: String }, { _id: false }), default: undefined },
}, { timestamps: true });

module.exports = mongoose.models.AutoReplySettings || mongoose.model('AutoReplySettings', settingsSchema);
