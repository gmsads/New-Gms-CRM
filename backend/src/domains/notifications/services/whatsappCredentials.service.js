/**
 * whatsappCredentials.service.js
 * Single place to resolve WhatsApp Cloud API credentials.
 * Order: explicit config -> saved Integrations settings (encrypted) -> env vars.
 */

const IntegrationRegistry = require('../../integration/models/integrationRegistry.model');
const { decrypt } = require('../../../utils/secretBox');

const loadSavedWhatsAppConfig = async (tenantId = null) => {
  try {
    const query = { provider: 'WHATSAPP', status: 'CONNECTED' };
    if (tenantId) query.tenantId = tenantId;
    const doc = await IntegrationRegistry.findOne(query).sort({ updatedAt: -1 }).lean();
    if (!doc || !doc.config) return {};
    return {
      paused: !doc.isActive,
      phoneNumberId: doc.config.phoneNumberId || '',
      wabaId: doc.config.wabaId || '',
      templateLanguage: doc.config.templateLanguage || '',
      accessToken: decrypt(doc.config.accessToken),
      appSecret: decrypt(doc.config.appSecret),
    };
  } catch (err) {
    console.warn('[WhatsAppCredentials] Could not load saved settings:', err.message);
    return {};
  }
};

const resolveWhatsAppCredentials = async (config = {}) => {
  const saved = (config.accessToken && config.phoneNumberId) ? {} : await loadSavedWhatsAppConfig(config.tenantId);
  const templateLanguage = saved.templateLanguage || 'en_US';
  // Paused means nothing goes out, not even with the credentials in the server settings.
  if (saved.paused) return { accessToken: '', phoneNumberId: '', templateLanguage, paused: true };
  return {
    accessToken: config.accessToken || saved.accessToken || process.env.META_ACCESS_TOKEN || '',
    phoneNumberId: config.phoneNumberId || saved.phoneNumberId || process.env.META_PHONE_NUMBER_ID || '',
    templateLanguage,
  };
};

/**
 * What an incoming webhook is checked against. Pausing stops sending only: clients can still
 * write, so their messages must still be accepted.
 */
const resolveWebhookSettings = async () => {
  const saved = await loadSavedWhatsAppConfig();
  return {
    appSecret: process.env.META_APP_SECRET || saved.appSecret || '',
    phoneNumberId: saved.phoneNumberId || process.env.META_PHONE_NUMBER_ID || '',
  };
};

/** For reading a file a client sent, which is allowed while sending is paused. */
const resolveMediaToken = async () => (await loadSavedWhatsAppConfig()).accessToken || process.env.META_ACCESS_TOKEN || '';

module.exports = { resolveWhatsAppCredentials, resolveWebhookSettings, resolveMediaToken };
