/**
 * communicationChannel.controller.js
 * Communication Center setup for WhatsApp (Meta Cloud API), Email (SMTP) and SMS.
 * Settings live in IntegrationRegistry; secrets are encrypted and never sent back to the browser.
 * WhatsApp uses the same record as Settings > Integrations, so both screens stay in step.
 */

const IntegrationRegistry = require('../../domains/integration/models/integrationRegistry.model');
const { encrypt, decrypt, isEncrypted, isConfigured: encryptionConfigured, maskId } = require('../../utils/secretBox');
const whatsAppProvider = require('../../domains/notifications/providers/whatsApp.provider');
const emailProvider = require('../../domains/notifications/providers/email.provider');
const smsProvider = require('../../domains/notifications/providers/sms.provider');
const { graphVersion } = require('../../config/meta');
const { resolveSmtp, resolveSms } = require('../../domains/notifications/services/channelCredentials.service');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// secret: encrypted, never returned. masked: returned masked. Blank keeps the saved value for both.
const CHANNELS = {
  whatsapp: {
    provider: 'WHATSAPP',
    fields: {
      phoneNumberId: { masked: true },
      wabaId: { masked: true },
      accessToken: { secret: true },
      appSecret: { secret: true },
      quotationTemplate: {}, invoiceTemplate: {}, templateLanguage: {},
    },
    ready: (c) => Boolean(c.phoneNumberId && isEncrypted(c.accessToken)),
    missing: 'Add the Phone Number ID and the Access Token.',
  },
  email: {
    provider: 'EMAIL_SMTP',
    fields: {
      host: {}, port: {}, security: {}, username: {}, password: { secret: true },
      fromName: {}, fromEmail: {}, replyTo: {},
    },
    ready: (c) => Boolean(c.host && c.port && c.fromEmail && (!c.username || isEncrypted(c.password))),
    missing: 'Add the SMTP host, port, sender email and password.',
    check: (c) => {
      if (c.port && !(Number(c.port) >= 1 && Number(c.port) <= 65535)) return 'Port must be a number such as 465 or 587.';
      if (c.security && !['ssl', 'starttls', 'none'].includes(c.security)) return 'Choose SSL, STARTTLS or None for security.';
      if (c.fromEmail && !EMAIL_RE.test(c.fromEmail)) return 'The sender email is not a valid address.';
      if (c.replyTo && !EMAIL_RE.test(c.replyTo)) return 'The reply-to email is not a valid address.';
      return null;
    },
  },
  sms: {
    provider: 'SMS',
    fields: {
      gateway: {}, apiKey: { secret: true }, accountSid: { masked: true }, senderId: {},
      dltEntityId: {}, dltTemplateId: {}, quotationTemplateId: {}, invoiceTemplateId: {},
    },
    ready: (c) => Boolean(smsProvider.GATEWAYS.includes(c.gateway) && isEncrypted(c.apiKey) && c.senderId && (c.gateway !== 'TWILIO' || c.accountSid)),
    missing: 'Choose a gateway and add its API key and sender ID.',
    check: (c) => (c.gateway && !smsProvider.GATEWAYS.includes(c.gateway) ? 'Choose MSG91, Fast2SMS or Twilio.' : null),
  },
};

const tenantOf = (req) => req.user?.tenantId || null;
const clean = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());

const publicView = (key, doc) => {
  const spec = CHANNELS[key];
  const c = doc?.config || {};
  const config = {};
  for (const [field, f] of Object.entries(spec.fields)) {
    if (f.secret) config[`${field}Set`] = isEncrypted(c[field]);
    else if (f.masked) config[field] = c[field] ? maskId(c[field]) : '';
    else config[field] = c[field] ?? '';
  }
  return {
    channel: key,
    status: doc?.status || 'NOT_CONNECTED',
    isActive: Boolean(doc?.isActive),
    updatedAt: doc?.updatedAt || null,
    lastTest: c.lastTest || null,
    config,
  };
};

const findDoc = (key, req) => IntegrationRegistry.findOne({ tenantId: tenantOf(req), provider: CHANNELS[key].provider });

const channelOr404 = (req, res) => {
  const key = String(req.params.channel || '').toLowerCase();
  if (!CHANNELS[key]) {
    res.status(404).json({ success: false, message: 'Unknown channel. Use whatsapp, email or sms.' });
    return null;
  }
  return key;
};

const saveLastTest = async (doc, ok, message) => {
  if (!doc) return;
  doc.config = { ...(doc.config || {}), lastTest: { at: new Date(), ok, message: String(message || '').slice(0, 300) } };
  doc.markModified('config');
  await doc.save();
};

// GET /api/communications/channels
exports.listChannels = async (req, res) => {
  try {
    const docs = await IntegrationRegistry.find({ tenantId: tenantOf(req), provider: { $in: Object.values(CHANNELS).map((c) => c.provider) } }).lean();
    const data = Object.keys(CHANNELS).map((key) => publicView(key, docs.find((d) => d.provider === CHANNELS[key].provider)));
    res.json({ success: true, data, encryptionReady: encryptionConfigured() });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/communications/:channel/save
exports.saveChannel = async (req, res) => {
  const key = channelOr404(req, res);
  if (!key) return;
  try {
    const spec = CHANNELS[key];
    let doc = await findDoc(key, req);
    if (!doc) doc = new IntegrationRegistry({ tenantId: tenantOf(req), provider: spec.provider });
    const config = { ...(doc.config || {}) };

    const incoming = {};
    for (const field of Object.keys(spec.fields)) {
      if (req.body[field] !== undefined) incoming[field] = clean(req.body[field]);
    }
    if (Object.entries(incoming).some(([f, v]) => v && spec.fields[f].secret) && !encryptionConfigured()) {
      return res.status(500).json({ success: false, message: 'The server is missing INTEGRATION_ENCRYPTION_KEY, so passwords and keys cannot be stored safely. Set it in the backend .env and restart.' });
    }

    for (const [field, value] of Object.entries(incoming)) {
      const f = spec.fields[field];
      if (f.secret || f.masked) {
        if (value) config[field] = f.secret ? encrypt(value) : value; // blank keeps the saved one
      } else {
        config[field] = value;
      }
    }
    if (key === 'email' && config.fromEmail) config.fromEmail = config.fromEmail.toLowerCase();

    const problem = spec.check?.(config);
    if (problem) return res.status(400).json({ success: false, message: problem });

    const ready = spec.ready(config);
    delete config.lastTest; // settings changed: the old test result no longer applies
    doc.config = config;
    doc.markModified('config');
    doc.status = ready ? 'CONNECTED' : 'NEEDS_CONFIGURATION';
    doc.isActive = ready;
    await doc.save();
    res.json({ success: true, message: ready ? 'Saved. Send a test to make sure it works.' : `Saved, but not ready yet. ${spec.missing}`, data: publicView(key, doc) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/communications/:channel/active  { isActive }
exports.setActive = async (req, res) => {
  const key = channelOr404(req, res);
  if (!key) return;
  try {
    const doc = await findDoc(key, req);
    if (!doc || doc.status !== 'CONNECTED') return res.status(400).json({ success: false, message: 'Finish the setup before turning this channel on or off.' });
    doc.isActive = Boolean(req.body.isActive);
    await doc.save();
    res.json({ success: true, data: publicView(key, doc) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/communications/:channel/disconnect
exports.disconnectChannel = async (req, res) => {
  const key = channelOr404(req, res);
  if (!key) return;
  try {
    const doc = await findDoc(key, req);
    if (doc) {
      doc.config = {};
      doc.markModified('config');
      doc.status = 'NOT_CONNECTED';
      doc.isActive = false;
      await doc.save();
    }
    res.json({ success: true, message: 'Removed. Nothing will be sent on this channel.', data: publicView(key, doc) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/communications/:channel/test  { to, message?, templateName?, language? }
exports.testChannel = async (req, res) => {
  const key = channelOr404(req, res);
  if (!key) return;
  const doc = await findDoc(key, req).catch(() => null);
  if (!doc || doc.status !== 'CONNECTED') {
    return res.status(400).json({ success: false, message: `Not set up yet. ${CHANNELS[key].missing}` });
  }
  const to = clean(req.body.to);
  const who = req.user?.name || 'an admin';
  let result;
  try {
    if (key === 'whatsapp') {
      const c = doc.config || {};
      const payload = whatsAppProvider.formatPayload({
        recipientPhone: to.replace(/\D/g, '').length === 10 ? `91${to.replace(/\D/g, '')}` : to,
        templateName: clean(req.body.templateName) || 'hello_world',
        language: clean(req.body.language) || 'en_US',
      });
      if (!to) result = { success: false, error: 'Enter the WhatsApp number to send the test to.' };
      else result = await whatsAppProvider.send(payload, { accessToken: decrypt(c.accessToken), phoneNumberId: c.phoneNumberId });
    } else if (key === 'email') {
      const smtp = await resolveSmtp(tenantOf(req));
      result = await emailProvider.send({
        to,
        subject: 'Test email from your CRM',
        text: `This is a test email sent by ${who} from the Communication Center.\n\nIf you can read this, email sending works.`,
        html: `<p>This is a test email sent by <b>${who.replace(/</g, '&lt;')}</b> from the Communication Center.</p><p>If you can read this, email sending works.</p>`,
      }, { smtp });
    } else {
      const sms = await resolveSms(tenantOf(req));
      result = await smsProvider.send({ to, message: clean(req.body.message) }, { sms });
    }
  } catch (err) {
    result = { success: false, error: err.message };
  }
  const message = result.success
    ? `Test sent to ${to}. Check that it arrived.`
    : result.error || 'Sending failed.';
  await saveLastTest(doc, Boolean(result.success), message).catch(() => {});
  res.status(result.success ? 200 : 400).json({ success: Boolean(result.success), message, data: publicView(key, doc) });
};

// POST /api/communications/:channel/check — checks the login without sending anything
exports.checkChannel = async (req, res) => {
  const key = channelOr404(req, res);
  if (!key) return;
  const doc = await findDoc(key, req).catch(() => null);
  if (!doc || doc.status !== 'CONNECTED') return res.status(400).json({ success: false, message: `Not set up yet. ${CHANNELS[key].missing}` });
  let ok = false;
  let message = '';
  try {
    if (key === 'email') {
      await emailProvider.verify(await resolveSmtp(tenantOf(req)));
      ok = true;
      message = 'Logged in to the mail server.';
    } else if (key === 'whatsapp') {
      const c = doc.config || {};
      const version = graphVersion();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const resp = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(c.phoneNumberId)}?fields=display_phone_number,verified_name`, {
          headers: { Authorization: `Bearer ${decrypt(c.accessToken)}` },
          signal: controller.signal,
        });
        const data = await resp.json().catch(() => ({}));
        ok = resp.ok;
        message = resp.ok
          ? `Connected to ${data.verified_name || 'WhatsApp'}${data.display_phone_number ? ` (${data.display_phone_number})` : ''}.`
          : data?.error?.message || `Meta returned HTTP ${resp.status}`;
      } finally {
        clearTimeout(timer);
      }
    } else {
      return res.status(400).json({ success: false, message: 'SMS gateways have no login check. Send a test SMS instead.' });
    }
  } catch (err) {
    message = key === 'email' ? emailProvider.friendlySmtpError(err) : (err.name === 'AbortError' ? 'Meta did not respond in time.' : err.message);
  }
  await saveLastTest(doc, ok, message).catch(() => {});
  res.status(ok ? 200 : 400).json({ success: ok, message, data: publicView(key, doc) });
};
