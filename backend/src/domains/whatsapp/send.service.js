/**
 * send.service.js
 * Sends one message inside a chat and keeps it in the thread. WhatsApp allows free replies only
 * within 24 hours of the client's last message.
 */
const Conversation = require('./conversation.model');
const Message = require('./message.model');
const provider = require('../notifications/providers/whatsApp.provider');

const WINDOW = 24 * 36e5;
const windowEnds = (c) => (c.lastInboundAt ? new Date(new Date(c.lastInboundAt).getTime() + WINDOW) : null);
const windowOpen = (c) => Boolean(c.lastInboundAt) && windowEnds(c).getTime() > Date.now() + 5000;

const preview = (text) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, 140);

/** @param {{text:string, by:string, user?:any, buttons?:{id:string,title:string}[]}} m */
async function sendInChat(conv, { text, by, user, buttons = [] }) {
  const doc = await Message.create({
    conversation: conv._id, by, user, text, status: 'sending', at: new Date(), type: buttons.length ? 'interactive' : 'text',
    buttons: buttons.length ? buttons.map((b) => b.title) : undefined,
  });
  const base = { messaging_product: 'whatsapp', recipient_type: 'individual', to: conv.phone };
  const payload = buttons.length
    ? { ...base, type: 'interactive', interactive: { type: 'button', body: { text: text.slice(0, 1024) }, action: { buttons: buttons.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: b.title.slice(0, 20) } })) } } }
    : { ...base, type: 'text', text: { body: text.slice(0, 4096), preview_url: false } };
  const result = await provider.send(payload);
  doc.status = result.success ? 'sent' : 'failed';
  if (result.success) doc.waId = result.messageId; else doc.error = String(result.error || 'Not sent').slice(0, 300);
  await doc.save();
  if (result.success) await Conversation.updateOne({ _id: conv._id }, { $set: { lastMessageAt: doc.at, lastText: preview(text), lastFrom: 'out' } });
  return doc;
}

module.exports = { sendInChat, windowOpen, windowEnds, preview };
