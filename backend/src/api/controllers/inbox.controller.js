/**
 * inbox.controller.js
 * The WhatsApp inbox: who sees which chat, reading, replying, and the automatic reply settings.
 */
const { Readable } = require('stream');
const mongoose = require('mongoose');
const Conversation = require('../../domains/whatsapp/conversation.model');
const Message = require('../../domains/whatsapp/message.model');
const Settings = require('../../domains/whatsapp/autoReplySettings.model');
const NotificationMetadata = require('../../domains/notifications/models/notificationMetadata.model');
const { TEMPLATES } = require('../../domains/notifications/config/whatsappTemplates.config');
const { MESSAGES } = require('../../domains/notifications/services/messageSwitch.service');
const { resolveMediaToken, resolveWebhookSettings, resolveWhatsAppCredentials } = require('../../domains/notifications/services/whatsappCredentials.service');
const { sendInChat, windowOpen, windowEnds } = require('../../domains/whatsapp/send.service');
const { ordersOf } = require('../../domains/whatsapp/contact.service');
const settings = require('../../domains/whatsapp/settings.service');
const { writeReply } = require('../../domains/whatsapp/ai/writeReply');
const User = require('../../domains/users/user.model');
const { getManagedUserIds } = require('../../utils/team.helper');
const { encrypt, isEncrypted, isConfigured } = require('../../utils/secretBox');
const { graphVersion, GRAPH_URL } = require('../../config/meta');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (err) {
    if (!err.status) console.error('[inbox]', err);
    if (res.headersSent) return res.destroy();
    res.status(err.status || 500).json({ success: false, message: err.status ? err.message : 'Something went wrong. Please try again.' });
  }
};

// ── Who sees which chat ───────────────────────────────────────────────────────
// Every role is named here. getManagedUserIds answers "everyone" for HR, IT and Accounts,
// so a role that is not listed must be refused before it is asked.
const ALL = ['ADMIN', 'MD_CEO', 'MD', 'CEO', 'COO'];
const TEAM = ['BRANCH_HEAD', 'SALES_MANAGER', 'SR_SALES_MANAGER'];
const OWN = ['SALES_EXEC', 'SR_SALES_EXEC'];
const VENDORS = ['OPERATION_MANAGER', 'PRODUCTION_MANAGER', 'SERVICE_MANAGER'];
const SELLERS = [...TEAM, ...OWN];

async function scopeOf(user) {
  if (ALL.includes(user.role)) return {};
  if (VENDORS.includes(user.role)) return { kind: 'vendor' };
  if (OWN.includes(user.role)) return { assignedTo: user._id };
  if (TEAM.includes(user.role)) {
    const ids = (await getManagedUserIds(user)) || [String(user._id)];
    return { $or: [{ assignedTo: { $in: ids.map((id) => new mongoose.Types.ObjectId(String(id))) } }, { assignedTo: null, kind: { $ne: 'vendor' } }] };
  }
  throw httpError(403, 'You cannot see WhatsApp chats.');
}

async function chatFor(req, id = req.params.id) {
  const scope = await scopeOf(req.user);
  const conv = mongoose.isValidObjectId(id) ? await Conversation.findOne({ $and: [{ _id: id }, scope] }).populate('assignedTo', 'name') : null;
  if (!conv) throw httpError(404, 'Chat not found.');
  return conv;
}

const row = (c) => ({
  _id: c._id, phone: c.phone, name: c.name || '', kind: c.kind, lastText: c.lastText || '', lastFrom: c.lastFrom, lastMessageAt: c.lastMessageAt,
  needsReply: c.needsReply, why: c.needsReply ? c.why || '' : '', mode: c.mode, stopped: Boolean(c.stoppedAt),
  assignedTo: c.assignedTo ? { _id: c.assignedTo._id, name: c.assignedTo.name } : null,
});

const PAGE = 30;
// GET /api/inbox?filter=needs|unassigned&q=&before=
exports.list = wrap(async (req, res) => {
  const and = [await scopeOf(req.user)];
  const { filter } = req.query;
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (filter === 'needs') and.push({ needsReply: true });
  if (filter === 'unassigned') and.push({ assignedTo: null });
  if (q) {
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const digits = q.replace(/\D/g, '');
    and.push({ $or: [{ name: new RegExp(safe, 'i') }, ...(digits.length >= 3 ? [{ phone: new RegExp(digits) }] : [])] });
  }
  const before = new Date(String(req.query.before || ''));
  if (!Number.isNaN(before.getTime())) and.push({ lastMessageAt: { $lt: before } });
  const rows = await Conversation.find({ $and: and }).sort({ lastMessageAt: -1 }).limit(PAGE + 1).populate('assignedTo', 'name').lean();
  res.json({ success: true, data: rows.slice(0, PAGE).map(row), more: rows.length > PAGE });
});

exports.count = wrap(async (req, res) => {
  res.json({ success: true, data: { needsReply: await Conversation.countDocuments({ $and: [await scopeOf(req.user), { needsReply: true }] }) } });
});

const labelOf = (event) => (MESSAGES || []).find((m) => m.event === event)?.label || event;
/** Automatic order messages went to the same phone, so the thread shows them too. */
function fromNotification(n) {
  const vars = n.jobContext?.payload?.variables || [];
  const body = TEMPLATES[n.eventName]?.body;
  return {
    _id: n.notificationId, by: 'auto', type: 'text', label: labelOf(n.eventName),
    text: body && vars.length ? body.replace(/\{\{(\d+)\}\}/g, (_, i) => vars[i - 1] ?? '') : '',
    status: ['SENT', 'DELIVERED', 'READ'].includes(n.status) ? n.status.toLowerCase() : 'failed', error: n.errorMessage, at: n.sentAt || n.createdAt,
  };
}

const THREAD = 40;
exports.thread = wrap(async (req, res) => {
  const conv = await chatFor(req);
  const before = new Date(String(req.query.before || ''));
  const older = Number.isNaN(before.getTime()) ? {} : { $lt: before };
  const has = Object.keys(older).length;
  const [msgs, autos, orders] = await Promise.all([
    Message.find({ conversation: conv._id, ...(has && { at: older }) }).sort({ at: -1, _id: -1 }).limit(THREAD + 1).populate('user', 'name').lean(),
    NotificationMetadata.find({ recipientPhone: `+${conv.phone}`, channel: 'WHATSAPP', status: { $in: ['SENT', 'DELIVERED', 'READ', 'FAILED', 'DLQ'] }, ...(has && { createdAt: older }) })
      .select('+jobContext').sort({ createdAt: -1 }).limit(THREAD + 1).lean(),
    has ? [] : ordersOf(conv.phone),
  ]);
  const all = [...msgs.map((m) => ({
    _id: m._id, by: m.by, type: m.type, text: m.text, buttons: m.buttons, status: m.status, error: m.error, at: m.at, user: m.user?.name,
    file: m.media?.id ? { name: m.media.name || '', mime: m.media.mime || '' } : undefined,
  })), ...autos.map(fromNotification)].sort((a, b) => new Date(b.at) - new Date(a.at));
  res.json({
    success: true,
    data: {
      chat: { ...row(conv), windowOpen: windowOpen(conv), windowEnds: windowEnds(conv), canAssign: ALL.includes(req.user.role) || TEAM.includes(req.user.role) },
      orders: orders.map((o) => ({ _id: o._id, orderNumber: o.orderNumber, status: o.status })),
      messages: all.slice(0, THREAD).reverse(),
      more: all.length > THREAD,
    },
  });
});

exports.reply = wrap(async (req, res) => {
  const conv = await chatFor(req);
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) throw httpError(400, 'Write a message first.');
  if (text.length > 4000) throw httpError(400, 'This message is too long. Keep it under 4,000 characters.');
  if (!windowOpen(conv)) throw httpError(400, 'More than 24 hours have passed since this client wrote, so WhatsApp does not allow a reply here.');
  if (conv.stoppedAt && conv.lastInboundAt <= conv.stoppedAt) throw httpError(400, 'This client sent STOP. You can reply again if they write to you.');
  // Stop any automatic reply first, so the client never gets two answers.
  await Conversation.updateOne({ _id: conv._id }, { $set: { mode: 'person', personAt: new Date(), replyDueAt: null, replyJob: null } });
  const sent = await sendInChat(conv, { text, by: 'staff', user: req.user._id });
  if (sent.status === 'failed') throw httpError(502, `Not sent. ${sent.error}`);
  await Conversation.updateOne({ _id: conv._id }, { $set: { needsReply: false } });
  res.json({ success: true });
});

// The team takes over, or lets automatic replies carry on.
exports.take = wrap(async (req, res) => {
  const conv = await chatFor(req);
  await Conversation.updateOne({ _id: conv._id }, { $set: { mode: 'person', personAt: new Date(), replyDueAt: null, replyJob: null } });
  res.json({ success: true });
});
exports.done = wrap(async (req, res) => {
  const conv = await chatFor(req);
  await Conversation.updateOne({ _id: conv._id }, { $set: { mode: 'auto', needsReply: false } });
  res.json({ success: true });
});

async function assignable(user) {
  const filter = { status: { $in: ['ACTIVE', 'PROBATION'] }, role: { $in: SELLERS } };
  if (TEAM.includes(user.role)) {
    const ids = await getManagedUserIds(user);
    if (ids) filter._id = { $in: ids };
  } else if (!ALL.includes(user.role)) throw httpError(403, 'Only managers can assign chats.');
  return User.find(filter).select('name').sort({ name: 1 }).lean();
}
exports.people = wrap(async (req, res) => {
  res.json({ success: true, data: (await assignable(req.user)).map((u) => ({ _id: u._id, name: u.name })) });
});
exports.assign = wrap(async (req, res) => {
  const people = await assignable(req.user);
  const conv = await chatFor(req);
  const to = people.find((p) => String(p._id) === String(req.body?.userId));
  if (!to) throw httpError(400, 'Choose someone from your team.');
  await Conversation.updateOne({ _id: conv._id }, { $set: { assignedTo: to._id, assignedByHand: true } });
  if (String(to._id) !== String(req.user._id)) {
    await require('../../domains/hr/notification.model').create({
      recipient: to._id, sender: req.user._id, type: 'System', title: `WhatsApp chat for you: ${conv.name || `+${conv.phone}`}`.slice(0, 120),
      message: 'This chat was given to you.', link: `/inbox?chat=${conv._id}`,
    }).catch((err) => console.error('[inbox] assign alert:', err.message));
  }
  res.json({ success: true, message: `Given to ${to.name}.` });
});

// ── Files clients send ────────────────────────────────────────────────────────
const SHOWN = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/amr', 'video/mp4', 'video/3gpp'];
const MAX_FILE = 100 * 1024 * 1024; // the most WhatsApp allows
const metaHost = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && /(^|\.)(fbsbx\.com|facebook\.com|fbcdn\.net|whatsapp\.net)$/.test(u.hostname); } catch { return false; } };

exports.media = wrap(async (req, res) => {
  const msg = mongoose.isValidObjectId(req.params.id) ? await Message.findById(req.params.id).lean() : null;
  if (!msg?.media?.id) throw httpError(404, 'File not found.');
  await chatFor(req, msg.conversation);
  const token = await resolveMediaToken();
  if (!token) throw httpError(400, 'WhatsApp is not connected.');
  const headers = { Authorization: `Bearer ${token}` };
  const gone = () => httpError(404, 'WhatsApp no longer has this file. Ask the client to send it again.');
  const info = await fetch(`${GRAPH_URL}/${graphVersion()}/${encodeURIComponent(msg.media.id)}`, { headers, signal: AbortSignal.timeout(15000) });
  const meta = await info.json().catch(() => ({}));
  if (!info.ok || !metaHost(meta.url)) throw gone();
  if (Number(meta.file_size) > MAX_FILE) throw httpError(400, 'This file is too big to open here.');
  const file = await fetch(meta.url, { headers, signal: AbortSignal.timeout(120000) });
  if (!file.ok || !file.body) throw gone();
  const mime = String(meta.mime_type || msg.media.mime || '').split(';')[0];
  const shown = SHOWN.includes(mime);
  const name = (msg.media.name || `whatsapp-file.${(mime.split('/')[1] || 'bin').replace(/[^a-z0-9]/gi, '')}`).replace(/[\r\n"\\/]/g, '_');
  res.set({
    'Content-Type': shown ? mime : 'application/octet-stream', // anything else is only ever downloaded
    'Content-Disposition': `${shown ? 'inline' : 'attachment'}; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store',
  });
  const body = Readable.fromWeb(file.body);
  body.on('error', () => res.destroy());
  res.on('close', () => body.destroy());
  body.pipe(res);
});

// ── Automatic reply settings (admin) ──────────────────────────────────────────
async function view() {
  const [s, hook, creds] = await Promise.all([settings.load(), resolveWebhookSettings(), resolveWhatsAppCredentials()]);
  return {
    menuOn: Boolean(s.menuOn), aiOn: Boolean(s.aiOn), provider: s.provider || 'claude',
    claudeModel: s.claudeModel || settings.FIRST_CHOICE.claude, openaiModel: s.openaiModel || settings.FIRST_CHOICE.openai,
    claudeKeySet: isEncrypted(s.claudeKey), openaiKeySet: isEncrypted(s.openaiKey),
    facts: s.facts || '', perChatPerDay: s.perChatPerDay ?? 20, aiPerDay: s.aiPerDay ?? 300, lastProblem: s.lastProblem || null,
    models: settings.MODELS, encryptionReady: isConfigured(),
    receiving: { secretSet: Boolean(hook.appSecret), verifySet: Boolean(process.env.WEBHOOK_VERIFY_TOKEN), connected: Boolean(creds.accessToken), paused: Boolean(creds.paused) },
  };
}
exports.getSettings = wrap(async (req, res) => { res.json({ success: true, data: await view() }); });

exports.saveSettings = wrap(async (req, res) => {
  const b = req.body || {};
  const set = {};
  for (const f of ['menuOn', 'aiOn']) if (typeof b[f] === 'boolean') set[f] = b[f];
  if (b.provider !== undefined) {
    if (!settings.MODELS[b.provider]) throw httpError(400, 'Choose Claude or ChatGPT.');
    set.provider = b.provider;
  }
  for (const p of ['claude', 'openai']) {
    const model = b[`${p}Model`];
    if (model !== undefined) {
      if (!settings.MODELS[p].some((m) => m.id === model)) throw httpError(400, 'Choose a model from the list.');
      set[`${p}Model`] = model;
    }
    const key = typeof b[`${p}Key`] === 'string' ? b[`${p}Key`].trim() : '';
    if (key) {
      if (!isConfigured()) throw httpError(400, 'The server is missing INTEGRATION_ENCRYPTION_KEY, so keys cannot be stored safely.');
      if (key.length > 400 || /\s/.test(key)) throw httpError(400, 'That does not look like a key.');
      set[`${p}Key`] = encrypt(key); // blank keeps the saved one
    }
  }
  if (typeof b.facts === 'string') {
    if (b.facts.length > 12000) throw httpError(400, 'Keep the business details under 12,000 characters.');
    set.facts = b.facts.trim();
  }
  for (const [f, most] of [['perChatPerDay', 200], ['aiPerDay', 10000]]) {
    if (b[f] === undefined) continue;
    const n = Number(b[f]);
    if (!Number.isInteger(n) || n < 1 || n > most) throw httpError(400, `The daily limit must be between 1 and ${most.toLocaleString('en-IN')}.`);
    set[f] = n;
  }
  const next = { ...(await settings.load()), ...set };
  if (next.aiOn && !settings.aiFrom(next)) throw httpError(400, `Add your ${next.provider === 'openai' ? 'ChatGPT' : 'Claude'} key before you switch on AI replies.`);
  await Settings.findOneAndUpdate({ key: 'main' }, { $set: set, $unset: { lastProblem: 1 } }, { upsert: true, setDefaultsOnInsert: true });
  res.json({ success: true, message: 'Saved.', data: await view() });
});

// Shows the answer here only. Nothing goes to WhatsApp.
exports.tryQuestion = wrap(async (req, res) => {
  const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
  if (!question || question.length > 1000) throw httpError(400, 'Write a question a client might ask.');
  const s = await settings.load();
  const ai = settings.aiFrom(s);
  if (!ai) throw httpError(400, 'Save a key first.');
  try {
    const out = await writeReply({ ai, facts: s.facts, chat: [{ from: 'Client', text: question }] });
    res.json({ success: true, data: { action: out.action, text: out.text, why: out.why || '' } });
  } catch (err) { throw httpError(502, err.message); }
});
