/**
 * receive.service.js
 * Keeps each message a client sends and decides whether it gets an automatic reply.
 */
const Conversation = require('./conversation.model');
const Message = require('./message.model');
const { lookup, ownerFrom, tailOf } = require('./contact.service');
const { sendInChat, preview } = require('./send.service');
const { toPerson } = require('./handover.service');
const { WAIT, TOO_OLD } = require('./autoReply.service');

const STOP = /^(stop|stop all|stop promotions|stop messages|unsubscribe|opt ?out)[\s.!]*$/i;
const START = /^(start|unstop|subscribe|opt ?in)[\s.!]*$/i;
const FILES = ['image', 'video', 'audio', 'document', 'sticker'];
const LABEL = { image: 'Photo', video: 'Video', audio: 'Voice message', document: 'File', sticker: 'Sticker', location: 'Location', contacts: 'Contact card' };
const QUIET_AFTER = 24 * 36e5; // a finished chat goes back to automatic replies after a day

function read(m) {
  const base = { type: String(m.type || 'unknown').slice(0, 30) };
  if (m.type === 'text') return { ...base, text: m.text?.body || '' };
  if (m.type === 'button') return { ...base, text: m.button?.text || '' }; // a button on one of our templates
  if (m.type === 'interactive') {
    const r = m.interactive?.button_reply || m.interactive?.list_reply || {};
    return { ...base, text: r.title || '', buttonId: r.id };
  }
  if (m.type === 'reaction') return { ...base, text: m.reaction?.emoji || '' };
  if (m.type === 'location') {
    const l = m.location || {};
    return { ...base, text: [l.name, l.address, Number.isFinite(l.latitude) && `${l.latitude}, ${l.longitude}`].filter(Boolean).join('\n') };
  }
  if (FILES.includes(m.type)) {
    const f = m[m.type] || {};
    return { ...base, text: f.caption || '', media: { id: f.id, mime: String(f.mime_type || '').split(';')[0], name: f.filename } };
  }
  return base;
}

async function chatFor(phone, profileName) {
  const found = await Conversation.findOne({ phone });
  if (found?.assignedByHand && await ownerFrom([found.assignedTo])) return found;
  const who = await lookup(phone);
  const set = { kind: who.kind, client: who.client, prospect: who.prospect, vendor: who.vendor, assignedTo: who.assignedTo || null, tail: tailOf(phone), assignedByHand: false };
  const name = who.name || String(profileName || '').slice(0, 80);
  if (name) set.name = name;
  const save = () => Conversation.findOneAndUpdate({ phone }, { $set: set }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
  try { return await save(); } catch (err) {
    if (err.code === 11000) return save(); // two first messages at the same moment
    throw err;
  }
}

async function receive(m, profileName) {
  const phone = String(m.from || '').replace(/\D/g, '');
  if (!m.id || phone.length < 7 || phone.length > 15) return;
  // Meta gives whole seconds, which would sort a quick tap before the message it answers.
  // So a message that just arrived gets our own clock, and only a late one keeps Meta's time.
  const sentAt = Number(m.timestamp) * 1000 || Date.now();
  const at = new Date(Date.now() - sentAt < 60000 ? Date.now() : sentAt);
  const got = read(m);
  const conv = await chatFor(phone, profileName);

  let msg;
  try {
    msg = await Message.create({ ...got, text: String(got.text || '').slice(0, 5000), conversation: conv._id, waId: m.id, by: 'client', status: 'received', at });
  } catch (err) {
    if (err.code !== 11000) throw err;
    msg = await Message.findOne({ waId: m.id });
    if (!msg || msg.applied) return; // Meta sent it twice
  }

  if (m.type === 'reaction') { // a thumbs up needs no answer
    await Conversation.updateOne({ _id: conv._id }, { $max: { lastInboundAt: at } });
  } else {
    const set = { lastText: preview(got.text) || LABEL[m.type] || 'Message', lastFrom: 'in' };
    await Conversation.updateOne({ _id: conv._id }, { $set: set, $max: { lastInboundAt: at, lastMessageAt: at } });
    await route(conv, got, at);
  }
  msg.applied = true;
  await msg.save();
}

async function route(conv, got, at) {
  const fresh = Date.now() - at.getTime() < TOO_OLD;
  if (STOP.test(got.text || '')) {
    const before = await Conversation.findOneAndUpdate({ _id: conv._id }, { $set: { stoppedAt: at, replyDueAt: null, replyJob: null } });
    if (fresh && !before.stoppedAt) await sendInChat({ ...conv.toObject(), lastInboundAt: at }, { by: 'menu', text: 'Done. You will not get automatic messages from us. Send START if you want them again.' });
    return;
  }
  if (conv.stoppedAt && START.test(got.text || '')) {
    await Conversation.updateOne({ _id: conv._id }, { $set: { stoppedAt: null } });
    if (fresh) await sendInChat(conv, { by: 'menu', text: 'Done. You will get updates from us again.' });
    return;
  }
  const finished = conv.mode === 'person' && !conv.needsReply && conv.personAt && Date.now() - conv.personAt.getTime() > QUIET_AFTER;
  if (conv.stoppedAt || conv.kind === 'vendor' || !fresh || (conv.mode === 'person' && !finished)) {
    await toPerson(conv._id, conv.stoppedAt ? 'New message. This client asked for no automatic messages' : 'New message');
    return;
  }
  // Clearing the job makes a reply that is being written now give way to one that has read this message.
  const queued = await Conversation.updateOne({ _id: conv._id, ...(finished ? {} : { mode: 'auto' }) },
    { $set: { mode: 'auto', replyDueAt: new Date(Date.now() + WAIT), replyJob: null, replyTries: 0 } });
  if (!queued.matchedCount) await toPerson(conv._id, 'New message'); // someone took over just now
}

const RANK = { sent: ['sending'], delivered: ['sending', 'sent'], read: ['sending', 'sent', 'delivered'], failed: ['sending', 'sent'] };
/** Delivery ticks for messages sent from the inbox. Late updates never move a tick backwards. */
async function applyStatus(s) {
  if (!RANK[s.status]) return;
  const e = s.errors?.[0];
  const msg = await Message.findOneAndUpdate({ waId: s.id, status: { $in: RANK[s.status] } },
    { $set: { status: s.status, ...(s.status === 'failed' && { error: e ? `${e.title || e.message || 'Not delivered'} (${e.code})`.slice(0, 300) : 'Not delivered' }) } });
  // Meta can accept a message and fail it later. The client is still waiting for an answer.
  if (msg && s.status === 'failed') await toPerson(msg.conversation, 'The last reply was not delivered');
}

module.exports = { receive, applyStatus };
