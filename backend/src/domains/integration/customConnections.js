/**
 * customConnections.js
 * Connections the admin builds: checks what was typed, keeps secrets encrypted, and never
 * sends a saved secret back to the browser.
 */
const crypto = require('crypto');
const Custom = require('./models/customIntegration.model');
const Outbox = require('./models/outbox.model');
const { MAPPABLE } = require('./leadSources');
const { sourceNames } = require('./appConnections');
const { EVENTS } = require('./crmEvents');
const { parseAddress } = require('./outbound');
const { UNREAD } = require('./leadIntake.service');
const { encrypt, decrypt, isEncrypted } = require('../../utils/secretBox');

const no = (message) => Object.assign(new Error(message), { statusCode: 400 });
const text = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const COLOURS = ['blue', 'green', 'gold', 'red', 'violet', 'teal', 'pink', 'black'];
const AUTH = ['none', 'bearer', 'header', 'basic', 'query'];
const OWN_HEADERS = ['host', 'content-length', 'transfer-encoding', 'connection', 'upgrade', 'expect', 'te', 'trailer', 'content-type', 'x-event-id'];
const MOST = 30;

const okHeader = (name) => {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(name)) throw no(`"${name}" cannot be used as a header name.`);
  if (OWN_HEADERS.includes(name.toLowerCase())) throw no(`The ${name} header is set by the CRM.`);
  return name;
};
const okValue = (v) => { if (/[^\t\x20-\x7e\x80-\xff]/.test(v)) throw no('A key or header has a character that cannot be sent.'); return v; };

function readSend(b, old, kept) {
  const s = { on: b?.on === true, events: [], method: 'POST', url: old?.url || '', format: b?.format === 'form' ? 'form' : 'json', auth: { type: 'none', name: '', value: '' }, headers: [], fields: [], once: b?.once === true };
  if (!b) return old || s;
  s.events = [...new Set((Array.isArray(b.events) ? b.events : []).filter((e) => typeof e === 'string' && Object.hasOwn(EVENTS, e)))];
  if (['GET', 'POST', 'PUT', 'PATCH'].includes(b.method)) s.method = b.method;
  const typed = text(b.url, 1600);
  if (typed) { let u; try { u = parseAddress(typed); } catch (err) { throw no(err.message); } s.url = encrypt(u.href); }
  const keep = (v) => { if (isEncrypted(v)) kept.push(v); return v || ''; };

  const a = b.auth || {};
  if (AUTH.includes(a.type) && a.type !== 'none') {
    const name = text(a.name, 200); const typedValue = text(a.value, 4000);
    if (a.type === 'header') okHeader(name);
    if (a.type === 'query' && !/^[\w.-]{1,80}$/.test(name)) throw no('Enter the name of the key, for example api_key.');
    if (a.type === 'basic' && (!name || name.includes(':'))) throw no('Enter the user name.');
    const value = typedValue ? encrypt(okValue(typedValue)) : old?.auth?.type === a.type ? keep(old.auth.value) : '';
    if (!value && s.on) throw no('Enter the key or password for signing in.');
    s.auth = { type: a.type, name: a.type === 'bearer' ? '' : name, value };
  }
  const rows = (list, most) => (Array.isArray(list) ? list : []).slice(0, most).map((r) => ({ key: text(r?.key, 120), value: text(r?.value, 2000), secret: r?.secret === true })).filter((r) => r.key || r.value);
  for (const r of rows(b.headers, 10)) {
    okHeader(r.key);
    const value = r.value ? encrypt(okValue(r.value)) : keep(old?.headers?.find((h) => h.key === r.key)?.value);
    if (!value) throw no(`Enter a value for the ${r.key} header.`);
    s.headers.push({ key: r.key, value, secret: true });
  }
  for (const r of rows(b.fields, 40)) {
    if (!/^[\w-]+( [\w-]+)*(\.[\w-]+)*$/.test(r.key) || r.key.split('.').some((k) => ['__proto__', 'constructor', 'prototype'].includes(k))) throw no(`"${r.key || 'Empty'}" cannot be used as a field name. Use letters, numbers, - and _.`);
    if (!r.secret) { s.fields.push({ key: r.key, value: r.value, secret: false }); continue; }
    const value = r.value ? encrypt(r.value) : keep(old?.fields?.find((f) => f.key === r.key && f.secret)?.value);
    if (!value) throw no(`Enter a value for ${r.key}.`);
    s.fields.push({ key: r.key, value, secret: true });
  }
  for (const list of [s.headers, s.fields]) if (new Set(list.map((x) => x.key.toLowerCase())).size !== list.length) throw no('Two rows have the same name.');
  if (s.on) {
    if (!s.url) throw no('Enter the address to send to.');
    if (!s.events.length) throw no('Choose when to send.');
    if (!s.fields.length) throw no('Add at least one field to send.');
  }
  // Saved keys belong to the service they were typed for, so they do not follow a new address.
  if (typed && old?.url && kept.length) {
    const before = decrypt(old.url);
    if (!before || new URL(before).host !== new URL(decrypt(s.url)).host) throw no('You changed the address, so enter the keys again.');
  }
  return s;
}

async function save(b, user) {
  const old = b.id ? /^[a-f\d]{24}$/i.test(b.id) && await Custom.findById(b.id).lean() : null;
  if (b.id && !old) throw no('This connection was not found. It may have been deleted.');
  if (!old && await Custom.countDocuments() >= MOST) throw no(`You can have up to ${MOST} of your own connections.`);
  const name = text(b.name, 40).replace(/\s+/g, ' ');
  if (name.length < 2) throw no('Give this connection a name.');
  const taken = [...sourceNames(), 'Excel', 'Manual Entry', 'Referral', 'Cold Call', 'Exhibition', 'Other'].some((n) => n.toLowerCase() === name.toLowerCase());
  if (taken) throw no('This name is already used by the CRM. Choose another.');
  const twin = await Custom.findOne({ name, _id: { $ne: old?._id } }).collation({ locale: 'en', strength: 2 }).select('_id').lean();
  if (twin) throw no('You already have a connection with this name.');

  const send = readSend(b.send, old?.send, []);
  const r = b.receive || {};
  const receive = { on: r.on === true, secret: old?.receive?.secret || '', map: {} };
  if (receive.on && (!decrypt(receive.secret) || b.newLink === true)) receive.secret = encrypt(crypto.randomBytes(20).toString('hex'));
  for (const f of MAPPABLE) { const path = text(r.map?.[f], 200); if (path) receive.map[f] = path; }
  if (!send.on && !receive.on) throw no('Choose what this connection should do: send, receive, or both.');

  const set = { name, preset: text(b.preset, 30), colour: COLOURS.includes(b.colour) ? b.colour : 'blue', note: text(b.note, 300), send, receive };
  if (!old) return Custom.create({ ...set, isActive: true, createdBy: user._id });
  return Custom.findByIdAndUpdate(old._id, { $set: { ...set, 'state.lastError': '' } }, { returnDocument: 'after' });
}

function view(c) {
  const s = c.state || {}; const secret = decrypt(c.receive?.secret);
  const url = decrypt(c.send?.url);
  const saved = [c.send?.url, c.send?.auth?.value, c.receive?.secret, ...(c.send?.headers || []).map((h) => h.value), ...(c.send?.fields || []).filter((f) => f.secret).map((f) => f.value)].filter(isEncrypted);
  return {
    provider: `custom:${c._id}`, id: String(c._id), group: 'own', kind: 'custom', title: c.name, desc: c.note || (c.send?.on && c.receive?.on ? 'Sends and receives' : c.send?.on ? `Sends: ${c.send.events.map((e) => EVENTS[e]?.title.toLowerCase()).filter(Boolean).join(', ')}` : 'Receives leads'),
    colour: c.colour, preset: c.preset, note: c.note, status: 'CONNECTED', isActive: c.isActive,
    lastLeadAt: s.lastLeadAt || null, lastSentAt: s.lastSentAt || null, lastError: s.lastError || (s.unreadAt ? UNREAD : ''), keyUnreadable: saved.some((v) => !decrypt(v)),
    send: {
      on: Boolean(c.send?.on), events: c.send?.events || [], method: c.send?.method || 'POST', urlHost: url ? new URL(url).host : '', format: c.send?.format || 'json', once: Boolean(c.send?.once),
      auth: { type: c.send?.auth?.type || 'none', name: c.send?.auth?.name || '', saved: isEncrypted(c.send?.auth?.value) },
      headers: (c.send?.headers || []).map((h) => ({ key: h.key, saved: true })),
      fields: (c.send?.fields || []).map((f) => (f.secret ? { key: f.key, secret: true, saved: true, value: '' } : { key: f.key, secret: false, value: f.value })),
    },
    receive: { on: Boolean(c.receive?.on), path: c.receive?.on && secret ? `/webhooks/leads/custom/${c._id}/${secret}` : '', map: c.receive?.map || {} },
  };
}

async function remove(id) {
  await Custom.deleteOne({ _id: id });
  await Outbox.deleteMany({ target: `custom:${id}` });
}

module.exports = { save, view, remove, COLOURS };
