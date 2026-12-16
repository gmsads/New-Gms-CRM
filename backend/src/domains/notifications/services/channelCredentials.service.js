/**
 * channelCredentials.service.js
 * Saved settings for the Email (SMTP) and SMS channels.
 * Settings are stored in IntegrationRegistry (provider EMAIL_SMTP / SMS) with secrets
 * encrypted by secretBox. When nothing is saved, the SMTP_* and SMS_* env vars are used.
 */

const IntegrationRegistry = require('../../integration/models/integrationRegistry.model');
const { decrypt } = require('../../../utils/secretBox');

const loadSaved = async (provider, tenantId = null) => {
  try {
    const query = { provider, status: 'CONNECTED', isActive: true };
    if (tenantId) query.tenantId = tenantId;
    const doc = await IntegrationRegistry.findOne(query).sort({ updatedAt: -1 }).lean();
    return doc?.config || null;
  } catch (err) {
    console.warn(`[ChannelCredentials] Could not load ${provider} settings:`, err.message);
    return null;
  }
};

/** SMTP settings ready for nodemailer, or null when email is not set up. */
const resolveSmtp = async (tenantId = null) => {
  const c = await loadSaved('EMAIL_SMTP', tenantId);
  if (c) {
    return {
      host: c.host,
      port: Number(c.port) || 587,
      secure: c.security === 'ssl',
      requireTLS: c.security === 'starttls',
      user: c.username || '',
      pass: decrypt(c.password),
      fromName: c.fromName || '',
      fromEmail: c.fromEmail || c.username || '',
      replyTo: c.replyTo || '',
    };
  }
  if (!process.env.SMTP_HOST) return null;
  const port = Number(process.env.SMTP_PORT) || 587;
  return {
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    fromName: process.env.SMTP_FROM_NAME || '',
    fromEmail: process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || '',
    replyTo: '',
  };
};

/** SMS gateway settings, or null when SMS is not set up. */
const resolveSms = async (tenantId = null) => {
  const c = await loadSaved('SMS', tenantId);
  if (c) {
    return {
      gateway: c.gateway,
      apiKey: decrypt(c.apiKey),
      accountSid: c.accountSid || '',
      senderId: c.senderId || '',
      dltEntityId: c.dltEntityId || '',
      dltTemplateId: c.dltTemplateId || '',
      quotationTemplateId: c.quotationTemplateId || '',
      invoiceTemplateId: c.invoiceTemplateId || '',
    };
  }
  if (!process.env.SMS_GATEWAY || !process.env.SMS_API_KEY) return null;
  return {
    gateway: process.env.SMS_GATEWAY,
    apiKey: process.env.SMS_API_KEY,
    accountSid: process.env.SMS_ACCOUNT_SID || '',
    senderId: process.env.SMS_SENDER_ID || '',
    dltEntityId: process.env.SMS_DLT_ENTITY_ID || '',
    dltTemplateId: process.env.SMS_DLT_TEMPLATE_ID || '',
  };
};

module.exports = { resolveSmtp, resolveSms };
