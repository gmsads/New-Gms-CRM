/**
 * whatsappCredentials.service.js
 * Single place to resolve WhatsApp Cloud API credentials.
 * Order: explicit config -> saved Integrations settings (encrypted) -> env vars.
 */

const IntegrationRegistry = require('../../integration/models/integrationRegistry.model');
const { decrypt } = require('../../../utils/secretBox');

const loadSavedWhatsAppConfig = async (tenantId = null) => {
  try {
    const query = { provider: 'WHATSAPP', status: 'CONNECTED', isActive: true };
    if (tenantId) query.tenantId = tenantId;
    const doc = await IntegrationRegistry.findOne(query).sort({ updatedAt: -1 }).lean();
    if (!doc || !doc.config) return {};
    return {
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
  return {
    accessToken: config.accessToken || saved.accessToken || process.env.META_ACCESS_TOKEN || '',
    phoneNumberId: config.phoneNumberId || saved.phoneNumberId || process.env.META_PHONE_NUMBER_ID || '',
    templateLanguage: saved.templateLanguage || 'en_US',
  };
};

/** App secret used to verify webhook signatures. Env wins over saved settings. */
const resolveWebhookAppSecret = async () => {
  if (process.env.META_APP_SECRET) return process.env.META_APP_SECRET;
  const saved = await loadSavedWhatsAppConfig();
  return saved.appSecret || '';
};

module.exports = { resolveWhatsAppCredentials, resolveWebhookAppSecret, loadSavedWhatsAppConfig };
