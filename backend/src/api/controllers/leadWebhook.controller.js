/**
 * leadWebhook.controller.js
 * The addresses IndiaMART, Justdial, Sulekha, Google, Meta and the website send enquiries to.
 * No login here: each address is protected by its own long random secret.
 */
const crypto = require('crypto');
const querystring = require('querystring');
const { LEAD_SOURCES, bySlug, customSource } = require('../../domains/integration/leadSources');
const { save, work, findSource } = require('../../domains/integration/leadIntake.service');
const { decrypt, isEncrypted } = require('../../utils/secretBox');

const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

/** The connected source, or an answer already sent. A key problem on our side asks the sender to retry. */
async function open(res, provider, field = 'webhookSecret') {
  const doc = provider && await findSource(provider);
  const stored = doc?.config?.[field];
  if (!doc || doc.status !== 'CONNECTED' || !isEncrypted(stored)) { res.status(404).json({ message: 'Not found.' }); return null; }
  const secret = decrypt(stored);
  if (!secret) { console.error('[Lead sources] A saved key cannot be read. Check INTEGRATION_ENCRYPTION_KEY.'); res.status(503).json({ message: 'Try again later.' }); return null; }
  return { doc, secret };
}

const later = (row) => { if (row) work(row).catch((err) => console.error('[Lead sources]', err.message)); };
const failed = (res, err) => { console.error('[Lead sources] Could not save an enquiry:', err.name); res.status(500).json({ message: 'Try again later.' }); };

const parseBody = (body) => {
  if (typeof body !== 'string') return body && typeof body === 'object' ? body : {};
  const t = body.trim();
  if (!t) return {};
  try { const j = JSON.parse(t); if (j && typeof j === 'object') return j; } catch { /* not JSON */ }
  if (/^[\w.[\]%+-]+=/.test(t) && !/[\r\n<]/.test(t)) return { ...querystring.parse(t) };
  return t; // kept as it came, for a person to look at
};

exports.tools = { open, same, later, failed };

// The private link of a connection the admin made.
exports.custom = async (req, res) => {
  try {
    const provider = /^[a-f\d]{24}$/.test(req.params.id) ? `custom:${req.params.id}` : '';
    const ok = await open(res, provider);
    if (!ok) return undefined;
    if (!same(req.params.secret, ok.secret)) return res.status(404).json({ message: 'Not found.' });
    const body = parseBody(req.body);
    const all = typeof body === 'string' ? [body] : Array.isArray(body) ? body : [{ ...req.query, ...body }];
    const items = all.filter((d) => (typeof d === 'string' ? d : d && Object.keys(d).length)).slice(0, 200);
    if (!items.length) return res.status(200).json({ message: 'This link is working. Nothing was sent.' });
    if (JSON.stringify(items).length > 500000) return res.status(413).json({ message: 'Too large.' });
    const source = customSource(ok.doc.custom);
    const rows = [];
    for (const d of items) rows.push(await save(provider, d, { externalId: typeof d === 'string' ? '' : source.read(d).externalId }));
    res.status(200).json({ status: 'SUCCESS' });
    rows.forEach(later);
  } catch (err) { if (!res.headersSent) failed(res, err); }
  return undefined;
};

// Any of GET or POST, as JSON, a form or address parameters: these companies differ.
exports.link = async (req, res) => {
  try {
    const provider = bySlug(req.params.source);
    if (LEAD_SOURCES[provider]?.kind !== 'link') return res.status(404).json({ message: 'Not found.' });
    const ok = await open(res, provider);
    if (!ok) return undefined;
    if (!same(req.params.secret, ok.secret)) return res.status(404).json({ message: 'Not found.' });

    const body = parseBody(req.body);
    const all = typeof body === 'string' ? [body] : Array.isArray(body) ? body
      : provider === 'INDIAMART_LEADS' && Array.isArray(body.RESPONSE) ? body.RESPONSE : [{ ...req.query, ...body }];
    const items = all.filter((d) => (typeof d === 'string' ? d : d && Object.keys(d).length)).slice(0, 200);
    if (!items.length) return res.status(200).json({ message: 'This link is working. No enquiry was sent.' });
    if (JSON.stringify(items).length > 500000) return res.status(413).json({ message: 'Too large.' });

    const rows = [];
    for (const d of items) rows.push(await save(provider, d, { externalId: typeof d === 'string' ? '' : LEAD_SOURCES[provider].read(d).externalId }));
    if (provider === 'JUSTDIAL') res.status(200).type('text/plain').send('RECEIVED');
    else res.status(200).json({ code: 200, status: 'SUCCESS' });
    rows.forEach(later);
  } catch (err) { if (!res.headersSent) failed(res, err); }
  return undefined;
};

exports.google = async (req, res) => {
  try {
    const ok = await open(res, 'GOOGLE_ADS');
    if (!ok) return undefined;
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (typeof body.google_key !== 'string' || !same(body.google_key, ok.secret)) return res.status(401).json({ message: 'The key does not match the one in the CRM.' });
    const { google_key: _key, ...data } = body;
    // Google's test button may send the same id each time; each press should show in the log.
    const row = await save('GOOGLE_ADS', data, { externalId: data.is_test === true ? `test-${Date.now()}-${crypto.randomUUID()}` : data.lead_id });
    res.status(200).json({});
    later(row);
  } catch (err) { if (!res.headersSent) failed(res, err); }
  return undefined;
};

exports.metaVerify = async (req, res) => {
  try {
    const ok = await openMetaDraft(res);
    if (!ok) return undefined;
    if (req.query['hub.mode'] !== 'subscribe' || !same(req.query['hub.verify_token'] || '', ok.secret)) return res.sendStatus(403);
    return res.status(200).type('text/plain').send(String(req.query['hub.challenge'] || ''));
  } catch (err) { return failed(res, err); }
};

/** Meta checks the address before the Page is connected, so the verify token works from the start. */
async function openMetaDraft(res) {
  const doc = await findSource('FACEBOOK_LEAD_ADS');
  const secret = decrypt(doc?.config?.webhookSecret);
  if (!secret) { res.sendStatus(403); return null; }
  return { doc, secret };
}

exports.meta = async (req, res) => {
  try {
    const ok = await open(res, 'FACEBOOK_LEAD_ADS', 'appSecret');
    if (!ok) return undefined;
    const sent = req.get('x-hub-signature-256') || '';
    const right = req.rawBody && `sha256=${crypto.createHmac('sha256', ok.secret).update(req.rawBody).digest('hex')}`;
    if (!right || !same(sent, right)) return res.sendStatus(401);
    // Meta's ids are longer than JavaScript numbers can hold, so they are read as text.
    const body = JSON.parse(req.rawBody.toString('utf8').replace(/([:[,]\s*)(\d{16,})(?=\s*[,}\]])/g, '$1"$2"'));
    const rows = [];
    for (const e of Array.isArray(body?.entry) ? body.entry : []) {
      for (const c of Array.isArray(e?.changes) ? e.changes : []) {
        const v = c?.value;
        if (c?.field !== 'leadgen' || !v?.leadgen_id) continue;
        if (String(v.page_id || e.id) !== String(ok.doc.config.pageId)) continue; // another Page of the same app
        rows.push(await save('FACEBOOK_LEAD_ADS', { ...v, leadgen_id: String(v.leadgen_id) }, { externalId: String(v.leadgen_id) }));
      }
    }
    res.sendStatus(200);
    rows.forEach(later);
  } catch (err) { if (!res.headersSent) failed(res, err); }
  return undefined;
};
