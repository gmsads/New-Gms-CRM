/**
 * outpero.service.js
 * AI phone calls through Outpero. We send a lead to the AI employee's own link and Outpero rings
 * the person; the result comes back to our private link.
 *
 * Written from Outpero's public feature pages (December 2026). Their full API reference could not
 * be read, so the first real call should be checked.
 *
 * Every call costs money and rings a real person, so nothing here ever risks sending twice.
 */
const crypto = require('crypto');
const IntegrationRegistry = require('./models/integrationRegistry.model');
const { cleanPhone, str } = require('./leadSources');
const { fill, withCode } = require('./crmEvents');
const { call, parse } = require('./outbound');
const { decrypt } = require('../../utils/secretBox');

const IST = 5.5 * 3600e3;
const HOUR = 3600e3;
const DEFAULTS = { auto: false, sources: [], fromHour: 9, toHour: 19, dailyLimit: 50, fields: [{ key: 'name', value: '{{name}}' }, { key: 'city', value: '{{city}}' }, { key: 'requirement', value: '{{requirement}}' }] };

const find = () => IntegrationRegistry.findOne({ provider: 'OUTPERO', tenantId: null }).lean();
const isReady = (doc) => Boolean(doc?.status === 'CONNECTED' && doc.isActive && doc.config?.leadUrl && decrypt(doc.config.leadSecret));
const options = (doc) => ({ ...DEFAULTS, ...(doc?.config?.options || {}) });
const setState = (set) => IntegrationRegistry.updateOne({ provider: 'OUTPERO', tenantId: null }, { $set: Object.fromEntries(Object.entries(set).map(([k, v]) => [`state.${k}`, v])) });

const istNow = () => new Date(Date.now() + IST); // read with getUTC...
const inHours = (o) => { const h = istNow().getUTCHours(); return h >= o.fromHour && h < o.toHour; };
function nextOpening(o) {
  const n = istNow();
  const today = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) + o.fromHour * HOUR - IST;
  return new Date(today > Date.now() ? today : today + 24 * HOUR);
}
const clock = (h) => `${h % 12 || 12} ${h < 12 || h === 24 ? 'am' : 'pm'}`;
const mobile = (phone) => { const p = cleanPhone(phone); return /^[6-9]\d{9}$/.test(p) ? p : ''; };

/** Should this new lead be called without anyone pressing a button? */
async function wants(lead) {
  const doc = await find();
  if (!isReady(doc)) return false;
  const o = options(doc);
  return o.auto === true && o.sources.includes(lead.source) && Boolean(mobile(lead.phone));
}

/** Counts one call for today. false when today's limit is used up. */
async function takeCall(limit) {
  const day = istNow().toISOString().slice(0, 10);
  const q = { provider: 'OUTPERO', tenantId: null };
  await IntegrationRegistry.updateOne({ ...q, 'state.day': { $ne: day } }, { $set: { 'state.day': day, 'state.used': 0 } });
  return (await IntegrationRegistry.updateOne({ ...q, 'state.day': day, 'state.used': { $lt: limit } }, { $inc: { 'state.used': 1 } })).modifiedCount === 1;
}

/** Sends one lead. Called by the outbox. */
async function send(row, cut, outcome) {
  const Lead = require('../telecrm/models/lead.model');
  const LeadActivity = require('../telecrm/models/leadActivity.model');
  const { tellAdmins } = require('./outbox.service');
  const skip = (why) => ({ status: 'skipped', why, nextTryAt: null });
  if (cut) return { status: 'unsure', why: 'The server restarted while sending. The person may have been called, so it was not sent again.', nextTryAt: null };
  const doc = await find();
  if (!isReady(doc)) return skip('Outpero was off.');
  const o = options(doc);
  const lead = await Lead.findById(row.lead).lean();
  const phone = mobile(lead?.phone);
  if (!lead || lead.isDeleted || !phone) return skip('This lead has no Indian mobile number.');
  if (!inHours(o)) return row.by ? skip('Outside your calling hours.') : { status: 'retry', nextTryAt: nextOpening(o), tries: 0, why: `Waiting for calling hours, from ${clock(o.fromHour)}.` };
  if (!row.by && lead.currentStatus !== 'New') return skip('Someone already started working on this lead.');
  if (!await takeCall(o.dailyLimit)) return skip(`Today's limit of ${o.dailyLimit} calls is used up.`);

  const body = {};
  for (const f of o.fields) if (f.key && !['__proto__', 'phone', 'crm_lead_id'].includes(f.key)) body[f.key] = String(fill(f.value, row.data));
  Object.assign(body, { phone: withCode(phone), crm_lead_id: String(lead._id) });
  const secret = decrypt(doc.config.leadSecret);
  let r;
  try {
    const res = await call(doc.config.leadUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Outpero-Lead-Secret': secret }, body: JSON.stringify(body) });
    const ok = res.status >= 200 && res.status < 300;
    const why = ok ? '' : [401, 403].includes(res.status) ? 'Outpero did not accept the secret. Copy it again from Outpero.' : res.status === 429 ? 'Outpero is receiving too many leads.' : `Outpero refused this lead (${res.status}).`;
    r = { ok, http: res.status, reply: res.text.split(secret).join('•••').slice(0, 1000), why, again: res.status === 429 ? 'safe' : res.status >= 500 || res.status === 408 ? 'maybe' : 'no' };
  } catch (err) { r = { ok: false, http: null, reply: '', why: err.message, again: err.final ? 'no' : err.reached === false ? 'safe' : 'maybe' }; }

  const set = outcome(row, r, true);
  // A person pressed the button and is waiting for the answer, so it is not repeated behind their back.
  if (set.status === 'retry' && row.by) Object.assign(set, { status: 'failed', nextTryAt: null });
  // Not called, so it does not use up today's limit.
  if (['retry', 'failed'].includes(set.status)) await IntegrationRegistry.updateOne({ provider: 'OUTPERO', tenantId: null, 'state.used': { $gt: 0 } }, { $inc: { 'state.used': -1 } });
  if (set.status === 'sent') {
    const who = row.byName || 'Outpero';
    const entry = { type: 'AI_CALL', title: 'AI call requested', description: 'Outpero will call this person shortly.', performedBy: row.by || undefined, performedByName: who };
    await setState({ lastSentAt: new Date(), lastError: '' });
    await Lead.updateOne({ _id: lead._id }, { $push: { timeline: entry }, $inc: { __v: 1 } });
    await LeadActivity.create({ leadId: lead._id, performedBy: row.by || null, performedByName: who, activityType: 'AI_CALL', description: entry.title });
  } else {
    await setState({ lastError: set.why });
    if (set.status !== 'retry' && !row.by) await tellAdmins('Outpero', set.why).catch(() => {});
  }
  return set;
}

/** Someone pressed "AI call" on a lead. Throws a plain reason when it cannot be done. */
async function callNow(lead, user) {
  const Outbox = require('./models/outbox.model');
  const outbox = require('./outbox.service');
  const { read } = require('./crmEvents');
  const no = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
  const doc = await find();
  if (!isReady(doc)) throw no('AI calls are not set up. An admin can add Outpero in Settings, then Integrations.');
  const o = options(doc);
  if (!mobile(lead.phone)) throw no('AI calls work only for Indian mobile numbers.');
  if (!inHours(o)) throw no(`AI calls are allowed from ${clock(o.fromHour)} to ${clock(o.toHour)}.`);
  const recent = await Outbox.findOne({ target: 'OUTPERO', lead: lead._id, status: { $in: ['new', 'sending', 'retry', 'sent', 'unsure'] }, createdAt: { $gt: new Date(Date.now() - 10 * 60e3) } }).lean();
  if (recent) throw no('This person was sent for an AI call in the last 10 minutes.', 409);
  // The ten-minute slot is part of the key, so two people pressing together make one call.
  const row = await outbox.add('OUTPERO', 'LEAD_ADDED', `call:${lead._id}:${Math.floor(Date.now() / 600e3)}`, read('LEAD_ADDED', lead),
    { lead: lead._id, by: user._id, byName: user.name, status: 'sending', tries: 1, nextTryAt: new Date(Date.now() + 120e3) });
  if (!row) throw no('This person was just sent for an AI call.', 409);
  const set = await outbox.work(row.toObject());
  if (set.status === 'sent') return 'Outpero will call this person shortly. The result will appear in this lead.';
  throw no(set.why || 'The call could not be started.', set.status === 'skipped' ? 400 : 502);
}

// ── Results coming back ───────────────────────────────────────────────────────
/** true, false, or null when signing is not used. */
function signedOk(req, secret) {
  if (!secret) return null;
  const stamp = String(req.get('x-outpero-timestamp') || '');
  const given = String(req.get('x-outpero-signature') || '').replace(/^sha256=/, '');
  let at = /^\d+(\.\d+)?$/.test(stamp) ? Number(stamp) : Date.parse(stamp);
  if (at < 1e11) at *= 1000; // seconds
  if (!(Math.abs(Date.now() - at) < 10 * 60e3) || !/^[a-f\d]{64}$/i.test(given)) return false;
  const want = crypto.createHmac('sha256', secret).update(`${stamp}.`).update(req.rawBody || Buffer.alloc(0)).digest();
  return crypto.timingSafeEqual(want, Buffer.from(given, 'hex'));
}

/** Their payload can be flat or nested, so each field is looked for at any level. */
function look(data, key, depth = 0) {
  if (!data || typeof data !== 'object' || depth > 4) return undefined;
  if (Object.hasOwn(data, key) && data[key] != null) return data[key];
  for (const v of Object.values(data)) { const f = look(v, key, depth + 1); if (f !== undefined) return f; }
  return undefined;
}
const words = (v, max) => (v && typeof v === 'object' ? Object.entries(v).filter(([, x]) => x != null && typeof x !== 'object' && x !== '').map(([k, x]) => `${k.replace(/_/g, ' ')}: ${x}`).join(', ') : str(v, max)).slice(0, max);
const callId = (data) => str(look(data, 'call_id'), 150);

async function handle(row, data) {
  const Lead = require('../telecrm/models/lead.model');
  const LeadActivity = require('../telecrm/models/leadActivity.model');
  const Notification = require('../hr/notification.model');
  const id = callId(data);
  const status = str(look(data, 'status'), 40);
  if (!id || !status) return { status: 'test', why: 'Not a finished call, so nothing was changed.' };

  const ref = str(look(data, 'crm_lead_id'), 40);
  let lead = /^[a-f\d]{24}$/i.test(ref) ? await Lead.findOne({ _id: ref, isDeleted: { $ne: true } }).lean() : null;
  if (!lead) {
    const { phoneMatch } = require('./leadIntake.service');
    for (const p of [look(data, 'to'), look(data, 'from')].map(cleanPhone).filter(Boolean)) {
      lead = await Lead.findOne({ phone: phoneMatch(p), isDeleted: { $ne: true } }).sort({ createdAt: -1 }).lean();
      if (lead) break;
    }
  }
  if (!lead) return { status: 'paused', why: 'No lead has this phone number.' };
  const name = str(lead.contactPerson, 120);
  if (await LeadActivity.exists({ leadId: lead._id, activityType: 'AI_CALL', 'metadata.callId': id })) return { status: 'added', lead: lead._id, name };

  const seconds = Math.round(Number(look(data, 'duration_s'))) || 0;
  const outcome = words(look(data, 'outcome'), 120);
  const summary = words(look(data, 'summary'), 1200);
  const learnt = words(look(data, 'captured'), 500);
  const title = `AI call: ${outcome || (status === 'completed' ? 'answered' : status)}`.slice(0, 150);
  const talked = seconds ? `Talked for ${seconds >= 60 ? `${Math.floor(seconds / 60)} min ` : ''}${seconds % 60} sec` : '';
  const description = [summary, learnt, talked].filter(Boolean).map((t) => t.replace(/[.\s]+$/, '')).join('. ') || 'No summary was sent.';
  const recording = str(look(data, 'recording_url'), 1500);
  const link = /^https:\/\//i.test(recording) ? recording : undefined;
  const entry = { type: 'AI_CALL', title, description, performedByName: 'Outpero', ...(link && { link, linkUntil: new Date(Date.now() + 24 * HOUR) }) };

  await Lead.updateOne({ _id: lead._id }, { $push: { timeline: entry }, $inc: { __v: 1 }, ...(summary && { $set: { lastRemark: summary.slice(0, 500) } }) });
  await LeadActivity.create({ leadId: lead._id, performedByName: 'Outpero', activityType: 'AI_CALL', description: `${title}. ${description}`, metadata: { callId: id, status, seconds, outcome } });
  if (lead.assignedEmployee) {
    await Notification.create({ recipient: lead.assignedEmployee, type: 'System', priority: 'HIGH', link: '/telecrm/my-leads', title: `AI called ${name || 'your lead'}`.slice(0, 120), message: (outcome || summary || 'Open the lead to see the result.').slice(0, 300) });
  }
  return { status: 'added', lead: lead._id, name };
}

module.exports = { DEFAULTS, find, isReady, options, wants, send, callNow, signedOk, callId, handle };
