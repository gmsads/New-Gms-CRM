/**
 * outbox.service.js
 * Sends CRM events to connected services. Every message is saved first, sent straight after,
 * and tried again later when the other side is down.
 */
const Outbox = require('./models/outbox.model');
const Custom = require('./models/customIntegration.model');
const { EVENTS, read, fill } = require('./crmEvents');
const { call } = require('./outbound');
const { decrypt, isEncrypted } = require('../../utils/secretBox');

const MIN = 60e3;
const LEASE = 2 * MIN;
const WAITS = [1, 5, 30, 120].map((m) => m * MIN);
const TOGETHER = 8;
const PER_SERVICE = 2;

const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);
/** "customer.name" puts name inside customer. */
function put(target, path, value) {
  const parts = path.split('.');
  if (parts.some((p) => !p || UNSAFE.has(p))) return;
  let at = target;
  for (const p of parts.slice(0, -1)) { if (typeof at[p] !== 'object' || at[p] === null) at[p] = {}; at = at[p]; }
  at[parts.at(-1)] = value;
}

const open = (v) => { const plain = decrypt(v); if (isEncrypted(v) && !plain) throw Object.assign(new Error('A saved key cannot be read. Enter it again.'), { final: true, reached: false }); return plain; };

/** The exact request for a custom connection, and the secrets in it so they can be hidden from the reply. */
function buildRequest(send, data, id) {
  const secrets = [];
  const url = new URL(open(send.url));
  const headers = { 'X-Event-Id': String(id) };
  for (const h of send.headers || []) { const v = open(h.value); secrets.push(v); headers[h.key] = v; }
  const a = send.auth || {};
  if (a.type && a.type !== 'none') {
    const v = open(a.value); secrets.push(v);
    if (a.type === 'bearer') headers.Authorization = `Bearer ${v}`;
    if (a.type === 'header') headers[a.name] = v;
    if (a.type === 'query') url.searchParams.set(a.name, v);
    if (a.type === 'basic') { const b = Buffer.from(`${a.name}:${v}`).toString('base64'); secrets.push(b); headers.Authorization = `Basic ${b}`; }
  }
  const flat = (send.fields || []).map((f) => {
    if (!f.secret) return [f.key, fill(f.value, data)];
    const v = open(f.value); secrets.push(v); return [f.key, v];
  });
  let body = null;
  if (send.method === 'GET') flat.forEach(([k, v]) => url.searchParams.set(k, String(v)));
  else if (send.format === 'form') { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(flat.map(([k, v]) => [k, String(v)])).toString(); }
  else { const o = {}; flat.forEach(([k, v]) => put(o, k, v)); headers['Content-Type'] = 'application/json'; body = JSON.stringify(o); }
  return { url: url.href, options: { method: send.method, headers, body }, secrets };
}
const hide = (text, secrets) => secrets.filter((s) => s && s.length > 3).reduce((t, s) => t.split(s).join('•••'), text);

const WORDS = { 400: 'It did not accept the details sent.', 401: 'It did not accept the key.', 403: 'It did not accept the key.', 404: 'It says this address does not exist.', 429: 'It is receiving too many messages.' };
const explain = (status) => (status >= 300 && status < 400 ? 'It answered with a redirect. Use the final address.' : status >= 500 ? `It has a problem on its side (${status}).` : `${WORDS[status] || 'It refused the message.'} (${status})`);

/** One real try. Never throws. */
async function sendCustom(send, data, id) {
  let secrets = [];
  try {
    const r = buildRequest(send, data, id);
    secrets = r.secrets;
    const res = await call(r.url, r.options);
    const ok = res.status >= 200 && res.status < 300;
    return { ok, http: res.status, reply: hide(res.text, secrets).slice(0, 1000), why: ok ? '' : explain(res.status), again: res.status === 429 ? 'safe' : res.status === 408 || res.status >= 500 ? 'maybe' : 'no' };
  } catch (err) {
    return { ok: false, http: null, reply: '', why: hide(err.message, secrets), again: err.final ? 'no' : err.reached === false ? 'safe' : 'maybe' };
  }
}

/** Decides what a try means. once: only repeat when it certainly never arrived. */
function outcome(row, r, once) {
  const base = { http: r.http, reply: r.reply || '', why: r.why || '', nextTryAt: null };
  if (r.ok) return { ...base, status: 'sent' };
  if (r.again === 'maybe' && once) return { ...base, status: 'unsure', why: `${r.why} It may still have arrived, so it was not sent again.` };
  const wait = r.again !== 'no' && WAITS[row.tries - 1];
  return wait ? { ...base, status: 'retry', nextTryAt: new Date(Date.now() + wait) } : { ...base, status: 'failed' };
}

async function tellAdmins(title, why) {
  const User = require('../users/user.model');
  const Notification = require('../hr/notification.model');
  const people = await User.find({ role: 'ADMIN', status: { $in: ['ACTIVE', 'PROBATION'] } }).select('_id').limit(10).lean();
  for (const p of people) {
    await Notification.findOneAndUpdate({ recipient: p._id, title: `${title}: a message was not delivered`.slice(0, 160), isRead: false },
      { $set: { message: why.slice(0, 300) }, $setOnInsert: { type: 'System', link: '/settings/integrations', priority: 'HIGH' } }, { upsert: true });
  }
}

/** Sends one claimed row. cut: the server stopped in the middle of the last try. */
async function work(row, cut = false) {
  let set;
  try {
    if (row.target === 'OUTPERO') set = await require('./outpero.service').send(row, cut, outcome);
    else {
      const c = await Custom.findById(row.target.slice(7)).lean();
      if (!c || !c.isActive || !c.send?.on) set = { status: 'skipped', why: 'This connection was off.', nextTryAt: null };
      else if (cut && c.send.once) set = { status: 'unsure', why: 'The server restarted while sending. It may have arrived, so it was not sent again.', nextTryAt: null };
      else {
        set = outcome(row, await sendCustom(c.send, row.data, row._id), c.send.once);
        const state = set.status === 'sent' ? { 'state.lastSentAt': new Date(), 'state.lastError': '' } : { 'state.lastError': set.why };
        await Custom.updateOne({ _id: c._id }, { $set: state });
        if (['failed', 'unsure'].includes(set.status)) await tellAdmins(c.name, set.why).catch(() => {});
      }
    }
  } catch (err) {
    console.error('[Integrations] send:', err.message);
    // Our own trouble (the database, for example). What was sent, if anything, is unknown.
    set = { status: 'unsure', why: 'Something went wrong in the CRM while sending. Check before sending it again.', nextTryAt: null };
  }
  await Outbox.updateOne({ _id: row._id }, { $set: set });
  return set;
}

// A few at a time, and never more than two to one service, so a service that does not answer
// cannot hold up the others.
const busy = new Map();
let workers = 0;

async function claim() {
  const now = new Date();
  const full = [...busy].filter(([, n]) => n >= PER_SERVICE).map(([target]) => target);
  const before = await Outbox.findOneAndUpdate({ status: { $in: ['new', 'retry', 'sending'] }, nextTryAt: { $lte: now }, target: { $nin: full } },
    { $set: { status: 'sending', nextTryAt: new Date(now.getTime() + LEASE) }, $inc: { tries: 1 } }, { sort: { nextTryAt: 1 }, returnDocument: 'before' }).lean();
  return before && { row: { ...before, tries: before.tries + 1 }, cut: before.status === 'sending' };
}

async function worker() {
  workers += 1;
  try {
    for (let c = await claim(); c; c = await claim()) {
      const { target } = c.row;
      busy.set(target, (busy.get(target) || 0) + 1);
      try { await work(c.row, c.cut); } finally { const left = busy.get(target) - 1; if (left) busy.set(target, left); else busy.delete(target); }
    }
  } catch (err) { console.error('[Integrations] send:', err.message); }
  workers -= 1;
}

/** Starts sending whatever is due. */
function tick() { for (let i = workers; i < TOGETHER; i += 1) worker(); }

async function add(target, event, key, data, more = {}) {
  await Outbox.init(); // the unique index is what stops doubles
  try { return await Outbox.create({ target, event, key: String(key), data, ...more }); } catch (err) { if (err.code === 11000) return null; throw err; }
}

/** Called when something happened. Never throws, so it cannot disturb the work it reports. */
async function announce(event, payload) {
  try {
    const spec = EVENTS[event];
    if (!spec || !payload) return;
    const list = await Custom.find({ isActive: true, 'send.on': true, 'send.events': event }).select('_id').lean();
    const calling = event === 'LEAD_ADDED' && await require('./outpero.service').wants(payload);
    if (!list.length && !calling) return;
    const data = read(event, payload);
    const key = `${event}:${spec.key(payload)}`;
    const lead = event === 'LEAD_ADDED' ? payload._id : null;
    for (const c of list) await add(`custom:${c._id}`, event, key, data, { lead });
    if (calling) await add('OUTPERO', event, key, data, { lead });
    setImmediate(tick);
  } catch (err) { console.error(`[Integrations] ${event}:`, err.message); }
}

let timer = null;
function start() {
  if (timer) return;
  timer = setInterval(tick, 15000);
  timer.unref?.();
}

module.exports = { announce, add, work, tick, start, sendCustom, tellAdmins };
