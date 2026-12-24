/**
 * autoReply.service.js
 * Answers clients by button menu and, when switched on, AI. A due reply is a date on the chat
 * record, so replies survive a restart, quick messages get one answer, and two servers never
 * answer the same chat twice.
 */
const crypto = require('crypto');
const Conversation = require('./conversation.model');
const Message = require('./message.model');
const { sendInChat, windowOpen } = require('./send.service');
const { toPerson } = require('./handover.service');
const { ordersOf } = require('./contact.service');
const settings = require('./settings.service');
const { autoMessages } = require('./autoMessages.service');
const { writeReply, hideMoney } = require('./ai/writeReply');
const { resolveWhatsAppCredentials } = require('../notifications/services/whatsappCredentials.service');
const { getTracking, company } = require('../../services/orderTracking.service');
const { trackUrl } = require('../../services/trackingLink.service');

const WAIT = 4000;            // a client often sends three short messages in a row
const LEASE = 3 * 60000;      // longer than the slowest AI answer, then another try is allowed
const TOO_OLD = 30 * 60000;   // answering an hour-old message by machine looks wrong
const HISTORY = 20;

const TRACK = { id: 'track', title: 'Track my order' };
const PRICE = { id: 'price', title: 'Ask for a price' };
const PERSON = { id: 'person', title: 'Talk to a person' };
const MENU = [TRACK, PRICE, PERSON];
const SOON = 'Thank you. Someone from our team will reply to you here.';
const GREETINGS = /^(hi+|hello|hey|hai|menu|start|namaste|namaskaram|good (morning|afternoon|evening))[\s!.]*$/i;
const TRACK_WORDS = /^(track( my)? order|track|order status|status)[\s?.!]*$/i;

const dayStart = () => {
  const ist = new Date(Date.now() + 5.5 * 36e5);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 5.5 * 36e5);
};

async function trackText(phone) {
  const lines = [];
  for (const o of await ordersOf(phone)) {
    const t = await getTracking(o._id);
    if (t.gone) continue;
    const now = t.state === 'cancelled' ? 'Cancelled' : t.state === 'completed' ? 'Completed'
      : [...new Set(t.items.map((i) => i.steps.find((s) => s.state === 'current')?.label || 'Confirmed'))].join(', ');
    lines.push(`Order ${t.orderNumber}: ${now}\n${trackUrl(o._id)}`);
  }
  return lines.length ? lines.join('\n\n').slice(0, 1000) : null;
}

/** What to answer. { text, buttons, by, person } where person is why the team must take over. */
async function decide(conv, s, chat) {
  const at = chat.map((m) => m.by).lastIndexOf('client');
  const last = chat[at];
  const said = (last.text || '').trim();
  const waiting = [];
  for (let i = at; i >= 0 && chat[i].by === 'client'; i -= 1) waiting.push(chat[i]);
  const tapped = (b) => waiting.some((m) => m.buttonId === b.id); // even if they typed something after it
  if (tapped(PERSON)) return { text: SOON, person: 'Asked to talk to a person' };
  if (tapped(PRICE)) return { text: 'Please tell us what you need: the product, size, quantity and place. Our team will reply here with the price.', person: 'Wants a price' };
  if (last.buttonId === TRACK.id || TRACK_WORDS.test(said)) {
    const text = await trackText(conv.phone);
    return text ? { text, buttons: [PERSON] } : { text: 'We could not find an order for this number. Our team can help you.', buttons: [PRICE, PERSON] };
  }
  if (waiting.some((m) => !['text', 'interactive', 'button', 'reaction'].includes(m.type))) return { text: 'Thank you, we got it. Our team will look at it and reply here.', person: 'Sent a file or a voice message' };

  const us = await company();
  const menu = { text: `Hello${us.name ? `, thank you for contacting ${us.name}` : ''}. This is our automatic assistant. How can we help you?`, buttons: MENU };
  if (s.menuOn && waiting.length === 1 && GREETINGS.test(said)) return menu;

  const ai = s.aiOn ? settings.aiFrom(s) : null;
  if (!ai) {
    const menuToday = chat.some((m) => m.by === 'menu' && m.buttons?.length === MENU.length && Date.now() - new Date(m.at) < 24 * 36e5);
    if (s.menuOn && !menuToday && !s.aiOn) return menu;
    return { text: SOON, person: 'Wrote a message the menu cannot answer' };
  }
  if (!await settings.takeAiRequest(s.aiPerDay ?? 300)) {
    await settings.noteProblem('The daily limit for AI requests was reached.');
    return { text: SOON, person: 'The daily limit for AI requests was reached' };
  }
  try {
    const names = { client: 'Client', ai: 'Assistant', menu: 'Assistant', staff: 'Team member', auto: 'Automatic message from us' };
    // The client may be answering one of our order messages.
    const autos = await autoMessages(conv.phone, { createdAt: { $gte: new Date(Date.now() - 7 * 864e5) }, limit: 5 });
    const all = [...chat, ...autos].filter((m) => m.text).sort((a, b) => new Date(a.at) - new Date(b.at));
    const out = await writeReply({ ai, facts: s.facts, phone: conv.phone, chat: all.map((m) => ({ from: names[m.by], text: m.by === 'auto' ? hideMoney(m.text) : m.text })) });
    if (out.action === 'person') return { text: SOON, person: out.why };
    const first = !chat.some((m) => m.by === 'ai' && Date.now() - new Date(m.at) < 24 * 36e5);
    return { by: 'ai', text: out.text, buttons: first ? [TRACK, PERSON] : [] };
  } catch (err) {
    console.error('[WhatsApp AI]', err.message);
    await settings.noteProblem(err.message);
    return { text: SOON, person: 'The AI could not answer' };
  }
}

async function answer(conv, job) {
  const s = await settings.load();
  // Off, paused, too late or over the limit: say nothing automatic and let the team know.
  let silent = null;
  if (!s.menuOn && !s.aiOn) silent = 'New message';
  else if (!windowOpen(conv) || Date.now() - conv.lastInboundAt.getTime() > TOO_OLD) silent = 'New message';
  else if (conv.replyTries > 2) silent = 'The automatic reply did not go out';
  else {
    const creds = await resolveWhatsAppCredentials();
    if (!creds.accessToken || !creds.phoneNumberId) silent = creds.paused ? 'WhatsApp sending is paused' : 'WhatsApp is not connected';
    else if (await Message.countDocuments({ conversation: conv._id, by: { $in: ['ai', 'menu'] }, at: { $gte: dayStart() } }) >= (s.perChatPerDay ?? 20)) silent = 'Many automatic replies today';
  }
  const mine = { _id: conv._id, replyJob: job, mode: 'auto', stoppedAt: null };
  if (silent) {
    if (await Conversation.exists(mine)) await toPerson(conv._id, silent);
    return;
  }
  const chat = (await Message.find({ conversation: conv._id }).sort({ at: -1, _id: -1 }).limit(HISTORY).lean()).reverse();
  if (!chat.some((m) => m.by === 'client')) return;
  const out = await decide(conv, s, chat);

  // The switches may have changed while the AI was writing.
  const now = await settings.load();
  if (!now.menuOn && !now.aiOn) out.text = null;
  if (out.by === 'ai' && !now.aiOn) { out.text = null; out.person = 'New message'; }
  // Only if nobody took over and nothing new arrived. Whoever clears the job is the one who sends.
  const claimed = await Conversation.findOneAndUpdate(mine, { $set: { replyDueAt: null, replyJob: null, replyTries: 0 } });
  if (!claimed) return;
  const sent = out.text ? await sendInChat(conv, { text: out.text, by: out.by || 'menu', buttons: out.buttons }) : null;
  if (out.person) await toPerson(conv._id, out.person);
  else if (!sent || sent.status === 'failed') await toPerson(conv._id, 'The automatic reply did not go out');
}

const working = new Set();
let timer = null;

async function tick() {
  while (working.size < 5) {
    const job = crypto.randomUUID();
    const conv = await Conversation.findOneAndUpdate(
      { replyDueAt: { $lte: new Date() }, mode: 'auto', stoppedAt: null },
      { $set: { replyDueAt: new Date(Date.now() + LEASE), replyJob: job }, $inc: { replyTries: 1 } },
      { sort: { replyDueAt: 1 }, returnDocument: 'after' },
    );
    if (!conv) return;
    const run = answer(conv, job).catch((err) => console.error('[WhatsApp auto reply]', err)).finally(() => working.delete(run));
    working.add(run);
  }
}

function start() {
  if (timer) return;
  let busy = false;
  timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await tick(); } catch (err) { console.error('[WhatsApp auto reply]', err.message); }
    busy = false;
  }, 2000);
  timer.unref?.();
}

module.exports = { start, WAIT, TOO_OLD };
