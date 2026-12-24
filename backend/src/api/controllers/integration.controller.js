/**
 * integration.controller.js
 * Settings > Integrations. Admin only.
 * Lead sources are set up here. WhatsApp shares its record with Communication Center and is set
 * up there. The rest are listed as not available, so nobody saves a key that does nothing.
 */
const crypto = require('crypto');
const IntegrationRegistry = require('../../domains/integration/models/integrationRegistry.model');
const LeadIntake = require('../../domains/integration/models/leadIntake.model');
const { LEAD_SOURCES } = require('../../domains/integration/leadSources');
const { connectPage } = require('../../domains/integration/metaLeads');
const { parseLink } = require('../../domains/integration/tradeIndia');
const { UNREAD, setState, pullTradeIndia, work } = require('../../domains/integration/leadIntake.service');
const { encrypt, decrypt, isEncrypted, isConfigured: encryptionConfigured } = require('../../utils/secretBox');

const NOT_BUILT = [
  { provider: 'CLICK_TO_WHATSAPP_ADS', title: 'Click to WhatsApp ads', desc: 'See which Meta ad started a WhatsApp chat.' },
  { provider: 'FACEBOOK_COMMENTS', title: 'Meta comments', desc: 'Reply to comments on Facebook and Instagram posts.' },
  { provider: 'RAZORPAY', title: 'Razorpay', desc: 'Collect payments with a payment link.' },
  { provider: 'GOOGLE_SHEETS', title: 'Google Sheets', desc: 'Copy CRM data to a sheet.' },
  { provider: 'GOOGLE_CALENDAR', title: 'Google Calendar', desc: 'Show appointments in your calendar.' },
  { provider: 'GOOGLE_BUSINESS', title: 'Google Business Profile', desc: 'Read and answer Google reviews.' },
];

const clean = (v) => (typeof v === 'string' ? v.trim().slice(0, 2000) : '');
const findDoc = (provider) => IntegrationRegistry.findOne({ provider, tenantId: null });
const bad = (res, message, status = 400) => res.status(status).json({ success: false, message });

function leadView(provider, doc) {
  const spec = LEAD_SOURCES[provider];
  const c = doc?.config || {}; const s = doc?.state || {};
  const secret = decrypt(c.webhookSecret);
  // Keys saved before this page worked did nothing, so they do not count as connected.
  const status = doc?.status === 'CONNECTED' && spec.ready(c) ? 'CONNECTED' : doc?.status !== 'NOT_CONNECTED' && (secret || s.lastError) ? 'NEEDS_CONFIGURATION' : 'NOT_CONNECTED';
  return {
    provider, group: 'leads', title: spec.title, desc: spec.desc, kind: spec.kind, status, isActive: Boolean(doc?.isActive),
    lastLeadAt: s.lastLeadAt || null, lastCheckAt: s.lastCheckAt || null, lastError: s.lastError || (s.unreadAt ? UNREAD : ''),
    keyUnreadable: isEncrypted(c.webhookSecret) && !secret,
    config: {
      path: !secret || spec.kind === 'pull' ? '' : spec.kind === 'link' ? `/webhooks/leads/${spec.slug}/${secret}` : `/webhooks/leads/${spec.slug}`,
      key: spec.kind === 'google' || spec.kind === 'meta' ? secret : '',
      pageId: c.pageId || '', pageName: c.pageName || '', accessTokenSet: isEncrypted(c.accessToken), appSecretSet: isEncrypted(c.appSecret),
      userId: c.userId || '', profileId: c.profileId || '', apiKeySet: isEncrypted(c.apiKey),
    },
  };
}

exports.getIntegrations = async (req, res) => {
  try {
    const docs = await IntegrationRegistry.find({ tenantId: null }).lean();
    const of = (p) => docs.find((d) => d.provider === p);
    const wa = of('WHATSAPP');
    res.json({
      success: true,
      data: [
        ...Object.keys(LEAD_SOURCES).map((p) => leadView(p, of(p))),
        { provider: 'WHATSAPP', group: 'messages', title: 'WhatsApp', desc: 'Order messages, client chats and automatic replies.', kind: 'elsewhere', status: wa?.status || 'NOT_CONNECTED', isActive: Boolean(wa?.isActive) },
        ...NOT_BUILT.map((n) => ({ ...n, group: 'later', kind: 'later', status: 'UNAVAILABLE', isActive: false })),
      ],
    });
  } catch (error) { bad(res, error.message, 500); }
};

exports.toggleIntegration = async (req, res) => {
  try {
    const { provider } = req.body;
    const doc = LEAD_SOURCES[provider] && await findDoc(provider);
    if (!doc || leadView(provider, doc).status !== 'CONNECTED') return bad(res, 'Set up this source before turning it on or off.');
    doc.isActive = Boolean(req.body.isActive);
    await doc.save();
    return res.json({ success: true, data: leadView(provider, doc) });
  } catch (error) { return bad(res, error.message, 500); }
};

/** Saves the details, then proves they work before calling the source connected. */
exports.connectIntegration = async (req, res) => {
  try {
    const { provider } = req.body;
    const spec = LEAD_SOURCES[provider];
    if (!spec) return bad(res, 'This integration is not available yet.');
    if (!encryptionConfigured()) return bad(res, 'The server has no INTEGRATION_ENCRYPTION_KEY, so keys cannot be stored safely. Add it in Render, then try again.', 500);

    const doc = await findDoc(provider) || new IntegrationRegistry({ provider, tenantId: null });
    const wasConnected = doc.status === 'CONNECTED' && spec.ready(doc.config);
    const old = { config: doc.config, state: doc.state };
    const newLink = req.body.newLink === true;
    const config = { ...(doc.config || {}) };
    if (spec.kind !== 'pull' && (!decrypt(config.webhookSecret) || newLink)) config.webhookSecret = encrypt(crypto.randomBytes(20).toString('hex'));

    let problem = '';
    if (spec.kind === 'meta' && !(newLink && wasConnected)) {
      const pageId = clean(req.body.pageId);
      if (pageId && !/^\d{5,25}$/.test(pageId)) return bad(res, 'The Page ID is a number, for example 102345678901234.');
      if (pageId) config.pageId = pageId;
      if (clean(req.body.accessToken)) config.accessToken = encrypt(clean(req.body.accessToken));
      if (clean(req.body.appSecret)) config.appSecret = encrypt(clean(req.body.appSecret));
      if (!spec.ready(config)) problem = 'Add the Page ID, access token and app secret to finish.';
      else {
        try {
          const page = await connectPage({ pageId: config.pageId, accessToken: decrypt(config.accessToken) });
          config.accessToken = encrypt(page.token); config.pageName = page.pageName;
        } catch (err) { problem = err.message; }
      }
    }
    if (spec.kind === 'pull') {
      let link;
      try { link = parseLink(clean(req.body.apiLink) || config.apiUrl); } catch (err) { return bad(res, err.message); }
      config.apiUrl = link.apiUrl;
      config.userId = clean(req.body.userId) || link.userId || config.userId;
      config.profileId = clean(req.body.profileId) || link.profileId || config.profileId;
      const key = clean(req.body.apiKey) || link.apiKey;
      if (key) config.apiKey = encrypt(key);
      if (!spec.ready(config)) problem = 'Add the user ID, profile ID and key to finish.';
    }

    // A mistake while changing a working connection must not switch it off.
    const keepOld = () => res.json({ success: true, message: `${problem} Nothing was changed, the old details are still in use.`, problem: true, data: leadView(provider, doc) });
    if (problem && wasConnected) return keepOld();

    doc.config = config;
    doc.markModified('config');
    doc.status = problem || spec.kind === 'pull' ? 'NEEDS_CONFIGURATION' : 'CONNECTED';
    if (!wasConnected && !problem) doc.isActive = true; // a source switched off on purpose stays off
    doc.state = { ...(doc.state || {}), lastError: problem };
    await doc.save();

    let message = '';
    if (spec.kind === 'pull' && !problem) {
      try {
        const r = await pullTradeIndia();
        message = r.found ? `Connected. ${r.found} inquiries found, ${r.added} new.` : 'Connected. No inquiries in the last day.';
        await IntegrationRegistry.updateOne({ _id: doc._id }, { $set: { status: 'CONNECTED' } });
      } catch (err) {
        problem = err.message;
        if (wasConnected) {
          Object.assign(doc, { config: old.config, state: old.state, status: 'CONNECTED' });
          doc.markModified('config'); doc.markModified('state');
          await doc.save();
          return keepOld();
        }
      }
    }
    return res.json({ success: true, message: problem || message || 'Saved.', problem: Boolean(problem), data: leadView(provider, await findDoc(provider)) });
  } catch (error) { return bad(res, error.message, 500); }
};

exports.disconnectIntegration = async (req, res) => {
  try {
    const { provider } = req.body;
    if (!LEAD_SOURCES[provider]) return bad(res, 'This integration is not available yet.');
    await IntegrationRegistry.updateOne({ provider, tenantId: null }, { $set: { config: {}, state: {}, status: 'NOT_CONNECTED', isActive: false } });
    return res.json({ success: true, data: leadView(provider, await findDoc(provider)) });
  } catch (error) { return bad(res, error.message, 500); }
};

// POST /check: ask TradeIndia now instead of waiting for the next 15 minutes
exports.checkNow = async (req, res) => {
  try {
    const r = await pullTradeIndia();
    return res.json({ success: true, message: r.added ? `${r.added} new inquiries added.` : 'No new inquiries.', data: leadView('TRADEINDIA', await findDoc('TRADEINDIA')) });
  } catch (error) { return bad(res, error.message); }
};

// GET /log/:provider: the last enquiries, as they arrived
exports.getLog = async (req, res) => {
  try {
    if (!LEAD_SOURCES[req.params.provider]) return bad(res, 'Unknown source.', 404);
    const rows = await LeadIntake.find({ provider: req.params.provider }).sort({ createdAt: -1 }).limit(50)
      .populate({ path: 'lead', select: 'leadNumber contactPerson' }).lean();
    await setState(req.params.provider, { unreadAt: null });
    return res.json({ success: true, data: rows.map((r) => ({
      id: r._id, at: r.createdAt, status: r.status, why: r.why, name: r.name || r.lead?.contactPerson || '', leadNumber: r.lead?.leadNumber || '', raw: r.raw.slice(0, 5000),
    })) });
  } catch (error) { return bad(res, error.message, 500); }
};

// POST /log/:id/retry: try an enquiry again after fixing the cause
exports.retryLog = async (req, res) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return bad(res, 'Enquiry not found.', 404);
    const row = await LeadIntake.findOneAndUpdate({ _id: req.params.id, status: { $in: ['check', 'paused', 'retry'] } },
      { $set: { status: 'new', tries: 0, nextTryAt: new Date(Date.now() + 120000) } }, { returnDocument: 'after' });
    if (!row) return bad(res, 'This enquiry is already done.', 409);
    await work(row);
    const now = await LeadIntake.findById(row._id).lean();
    return res.json({ success: true, message: ['added', 'repeat'].includes(now.status) ? 'Added to Lead Pool Master.' : now.why || 'Tried again.' });
  } catch (error) { return bad(res, error.message, 500); }
};
