/**
 * exotel.service.js
 * Talks to Exotel: checks the keys, starts a call, asks how a call ended.
 * Written from https://developer.exotel.com/docs/voice-v1 (read December 2026).
 *
 * Each call costs money and rings real people, so a request is never sent twice.
 */
const IntegrationRegistry = require('../../integration/models/integrationRegistry.model');
const { call, parse } = require('../../integration/outbound');
const { decrypt } = require('../../../utils/secretBox');

const HOSTS = { mumbai: 'api.in.exotel.com', singapore: 'api.exotel.com' };
const DEFAULTS = { record: true, announce: true, backup: [] };
const MAX_CALL_SECONDS = 3600;
const RING_SECONDS = 40;

const find = () => IntegrationRegistry.findOne({ provider: 'EXOTEL', tenantId: null }).lean();
const isReady = (doc) => Boolean(doc?.status === 'CONNECTED' && doc.isActive && keysOf(doc));
const options = (doc) => ({ ...DEFAULTS, ...(doc?.config?.options || {}) });
const setState = (set) => IntegrationRegistry.updateOne({ provider: 'EXOTEL', tenantId: null }, { $set: Object.fromEntries(Object.entries(set).map(([k, v]) => [`state.${k}`, v])) });

function keysOf(doc) {
  const c = doc?.config || {};
  const apiKey = decrypt(c.apiKey); const apiToken = decrypt(c.apiToken);
  return c.sid && c.number && HOSTS[c.region] && apiKey && apiToken ? { sid: c.sid, region: c.region, apiKey, apiToken, number: c.number } : null;
}
const auth = (k) => `Basic ${Buffer.from(`${k.apiKey}:${k.apiToken}`).toString('base64')}`;
const isExotel = (host) => /(^|\.)exotel\.(com|in)$/i.test(host);
const base = (k) => `https://${HOSTS[k.region]}/v1/Accounts/${encodeURIComponent(k.sid)}`;
const no = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

/** Exotel's own explanation, kept short and without anything that looks like a key. */
const reason = (text, k) => {
  const said = parse(text)?.RestException?.Message || (/<Message>([^<]{1,300})<\/Message>/.exec(text) || [])[1] || '';
  return [k.apiKey, k.apiToken].reduce((s, secret) => s.split(secret).join('•••'), String(said)).trim().slice(0, 200);
};

/** Asks for the account's last call. Nobody is called. Throws a plain reason. */
async function checkKeys(k) {
  let res;
  try { res = await call(`${base(k)}/Calls.json?PageSize=1`, { headers: { Authorization: auth(k) } }); } catch (err) { throw no(`Could not reach Exotel: ${err.message}`); }
  if ([401, 403].includes(res.status)) throw no('Exotel did not accept this API key and token.');
  if (res.status === 404) throw no('Exotel does not know this account in this region. Check the Account SID, and try the other region.');
  if (res.status !== 200) throw no(`Exotel answered with an error (${res.status}). Try again in a minute.`);
}

/**
 * Rings `from` (our person) first, then `to` (the client), and joins them.
 * Returns { ok, sid } or { ok: false, unsure, why }. unsure: it may have gone through.
 */
async function startCall(doc, { from, to, id, statusUrl, messageUrl }) {
  const k = keysOf(doc); const o = options(doc);
  const form = new URLSearchParams({
    From: `+91${from}`, To: `+91${to}`, CallerId: `0${k.number}`, CallType: 'trans', TimeLimit: String(MAX_CALL_SECONDS), TimeOut: String(RING_SECONDS),
    Record: String(Boolean(o.record)), CustomField: String(id), StatusCallback: statusUrl, StatusCallbackContentType: 'application/json',
  });
  form.append('StatusCallbackEvents[]', 'terminal'); form.append('StatusCallbackEvents[]', 'answered');
  if (o.record && o.announce) { form.append('StartPlaybackToNew', 'Both'); form.append('StartPlaybackValueNew', messageUrl); }
  let res;
  try {
    res = await call(`${base(k)}/Calls/connect.json`, { method: 'POST', headers: { Authorization: auth(k), 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString() });
  } catch (err) {
    return { ok: false, unsure: err.reached !== false, why: err.reached === false ? 'Could not reach Exotel. Try again in a minute.' : 'Exotel did not answer. If your phone rings, the call went through.' };
  }
  const sid = parse(res.text)?.Call?.Sid || (/<Sid>([\w-]+)<\/Sid>/.exec(res.text) || [])[1];
  if (res.status >= 200 && res.status < 300) return sid ? { ok: true, sid: String(sid).slice(0, 100) } : { ok: false, unsure: true, why: 'Exotel gave an answer the CRM could not read. If your phone rings, the call went through.' };
  if (res.status >= 500) return { ok: false, unsure: true, why: 'Exotel had a problem. If your phone rings, the call went through.' };
  const said = reason(res.text, k);
  const why = res.status === 401 ? 'Exotel did not accept the saved keys. An admin should check them in Settings, then Integrations.'
    : res.status === 402 ? 'The Exotel balance is finished. Please tell your admin.'
      : res.status === 429 ? 'Too many calls are being started. Wait a minute and try again.'
        : `Exotel refused this call${said ? `: ${said}` : ` (${res.status}).`}`;
  return { ok: false, unsure: false, why, account: [401, 402].includes(res.status) };
}

/** How a call stands now. null when Exotel could not say. { gone: true } when it does not know the call. */
async function callDetails(doc, sid) {
  const k = keysOf(doc);
  if (!k) return null;
  let res;
  try { res = await call(`${base(k)}/Calls/${encodeURIComponent(sid)}.json?details=true`, { headers: { Authorization: auth(k) } }); } catch { return null; }
  if (res.status === 404) return { gone: true };
  const c = res.status === 200 && parse(res.text)?.Call;
  return c ? readResult(c) : null;
}

const FINAL = ['completed', 'failed', 'busy', 'no-answer', 'canceled', 'cancelled'];
const word = (v) => (typeof v === 'string' ? v.trim().toLowerCase().replace(/\s+/g, '-') : '');
const seconds = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.min(Math.round(Number(v)), 86400));

/** The same facts from a callback or from call details, which name things a little differently. */
function readResult(d) {
  const more = d.Details || {};
  const legs = [].concat(d.Legs || more.Legs || []).map((l) => l?.Leg || l || {});
  const status = word(d.Status);
  return {
    status, final: FINAL.includes(status),
    talk: seconds(d.ConversationDuration ?? more.ConversationDuration),
    leg1: word(more.Leg1Status || legs[0]?.Status), leg2: word(more.Leg2Status || legs[1]?.Status),
    recording: typeof d.RecordingUrl === 'string' && /^https:\/\//i.test(d.RecordingUrl) ? d.RecordingUrl.slice(0, 2000) : '',
  };
}

module.exports = { HOSTS, DEFAULTS, MAX_CALL_SECONDS, RING_SECONDS, find, isReady, options, setState, keysOf, auth, isExotel, checkKeys, startCall, callDetails, readResult };
