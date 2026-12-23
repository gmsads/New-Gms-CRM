const IntegrationRegistry = require('../../domains/integration/models/integrationRegistry.model');
const { encrypt, decrypt, isEncrypted, isConfigured: encryptionConfigured, maskId } = require('../../utils/secretBox');

// (Removed: a startup job used to delete every integration record 2s after boot.)

const getTenantId = (req) => {
  return req.user?.tenantId || null;
};

const PROVIDERS_CONFIG = [
  { provider: 'FACEBOOK_LEAD_ADS', title: 'Meta Lead Ads', desc: 'Capture and manage leads from your Facebook Instant forms', initialStatus: 'NOT_CONNECTED', initialActive: false },
  { provider: 'FACEBOOK_COMMENTS', title: 'Meta Comments', desc: 'Automate responses to comments on your Facebook/Instagram posts.', initialStatus: 'NOT_CONNECTED', initialActive: false },
  { provider: 'CLICK_TO_WHATSAPP_ADS', title: 'Meta CTWA Ads', desc: 'Track Meta ad clicks, send conversion events, and manage CTWA campaigns.', initialStatus: 'NOT_CONNECTED', initialActive: false },
  { provider: 'WHATSAPP', title: 'WhatsApp API', desc: 'Connect Meta WhatsApp Cloud API for official bulk marketing and automated replies', initialStatus: 'NOT_CONNECTED', initialActive: false },
  { provider: 'INDIAMART_LEADS', title: 'IndiaMART Leads', desc: 'Real-time lead delivery via webhook Push API', initialStatus: 'NOT_CONNECTED', initialActive: false },
  { provider: 'JUSTDIAL', title: 'Justdial', desc: 'Capture leads directly from Justdial via webhooks', initialStatus: 'NOT_CONNECTED', initialActive: false },
  { provider: 'SULEKHA', title: 'Sulekha', desc: 'Integrate Sulekha lead alerts into your sales pipeline', initialStatus: 'NOT_CONNECTED', initialActive: false },
  { provider: 'TRADEINDIA', title: 'TradeIndia', desc: 'Sync B2B leads and inquiries from TradeIndia', initialStatus: 'NOT_CONNECTED', initialActive: false },
  { provider: 'RAZORPAY', title: 'Razorpay', desc: 'Accept payments in your chatbot flows with payment links', initialStatus: 'NOT_CONNECTED', initialActive: false },
  { provider: 'GOOGLE_SHEETS', title: 'Google Sheets', desc: 'Exchange data between chatbot and Google Sheets', initialStatus: 'NOT_CONNECTED', initialActive: false },
  { provider: 'GOOGLE_ADS', title: 'Google Ads', desc: 'Sync leads and offline conversions with Google Ads', initialStatus: 'NOT_CONNECTED', initialActive: false },
  { provider: 'GOOGLE_CALENDAR', title: 'Google Calendar', desc: 'Connect Google Calendar for booking automation and availability', initialStatus: 'NOT_CONNECTED', initialActive: false },
  { provider: 'GOOGLE_BUSINESS', title: 'Google Business Profile', desc: 'Manage reviews and messages from your Google Business Profile', initialStatus: 'NOT_CONNECTED', initialActive: false },
];

exports.getIntegrations = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    let integrations = await IntegrationRegistry.find({ tenantId });

    // Seed if none exist
    if (integrations.length === 0) {
      const seedData = PROVIDERS_CONFIG.map(p => ({
        tenantId,
        provider: p.provider,
        status: p.initialStatus,
        isActive: p.initialActive
      }));
      integrations = await IntegrationRegistry.insertMany(seedData);
    }

    const formattedData = PROVIDERS_CONFIG.map(config => {
      const dbEntry = integrations.find(i => i.provider === config.provider);
      return {
        ...config,
        status: dbEntry ? dbEntry.status : config.initialStatus,
        isActive: dbEntry ? dbEntry.isActive : config.initialActive,
        // Never send secrets to the browser: only masked ids and "is set" flags.
        config: publicConfig(dbEntry?.config)
      };
    });

    res.json({ success: true, data: formattedData });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

exports.toggleIntegration = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const { provider, isActive } = req.body;
    
    const integration = await IntegrationRegistry.findOne({ tenantId, provider });
    if (!integration || integration.status !== 'CONNECTED') {
      return res.status(400).json({ success: false, message: 'Connect this integration (save its credentials) before turning it on or off.' });
    }
    integration.isActive = Boolean(isActive);
    await integration.save();

    res.json({ success: true, data: toPublic(integration) });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

const SECRET_FIELDS = ['accessToken', 'appSecret', 'apiKey'];
const clean = (v) => (typeof v === 'string' ? v.trim() : '');

// Masked view of a stored config — safe to return to the frontend.
function publicConfig(config) {
  const c = config || {};
  const out = {};
  if (c.phoneNumberId) out.phoneNumberId = maskId(c.phoneNumberId);
  if (c.wabaId) out.wabaId = maskId(c.wabaId);
  for (const f of SECRET_FIELDS) out[`${f}Set`] = isEncrypted(c[f]);
  return out;
}

const toPublic = (integration) => ({
  provider: integration.provider,
  status: integration.status,
  isActive: integration.isActive,
  config: publicConfig(integration.config)
});

exports.connectIntegration = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const { provider } = req.body;
    if (!PROVIDERS_CONFIG.some(p => p.provider === provider)) {
      return res.status(400).json({ success: false, message: 'Unknown integration provider.' });
    }

    let integration = await IntegrationRegistry.findOne({ tenantId, provider });
    if (!integration) {
      integration = new IntegrationRegistry({ tenantId, provider });
    }
    const config = { ...(integration.config || {}) };

    // Blank fields keep the value already saved, so admins can update one key at a time.
    const incoming = provider === 'WHATSAPP'
      ? {
          phoneNumberId: clean(req.body.whatsappPhoneNumberId),
          wabaId: clean(req.body.whatsappWabaId),
          accessToken: clean(req.body.whatsappAccessToken),
          appSecret: clean(req.body.whatsappAppSecret)
        }
      : { apiKey: clean(req.body.apiKey) };

    const hasNewSecret = SECRET_FIELDS.some(f => incoming[f]);
    if (hasNewSecret && !encryptionConfigured()) {
      return res.status(500).json({
        success: false,
        message: 'Server is missing INTEGRATION_ENCRYPTION_KEY, so secrets cannot be stored safely. Ask the administrator to set it.'
      });
    }

    for (const [field, value] of Object.entries(incoming)) {
      if (!value) continue;
      config[field] = SECRET_FIELDS.includes(field) ? encrypt(value) : value;
    }

    // Only "Connected" when the required credentials are really saved.
    const ready = provider === 'WHATSAPP'
      ? Boolean(config.phoneNumberId && isEncrypted(config.accessToken))
      : isEncrypted(config.apiKey);

    integration.config = config;
    integration.markModified('config');
    integration.status = ready ? 'CONNECTED' : 'NEEDS_CONFIGURATION';
    integration.isActive = ready;
    await integration.save();

    res.json({
      success: true,
      message: ready ? 'Integration saved and connected.' : 'Saved, but required credentials are still missing.',
      data: toPublic(integration)
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/integrations/disconnect — remove saved credentials
exports.disconnectIntegration = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const { provider } = req.body;
    const integration = await IntegrationRegistry.findOne({ tenantId, provider });
    if (!integration) return res.json({ success: true, data: { provider, status: 'NOT_CONNECTED', isActive: false, config: {} } });
    integration.config = {};
    integration.markModified('config');
    integration.status = 'NOT_CONNECTED';
    integration.isActive = false;
    await integration.save();
    res.json({ success: true, data: toPublic(integration) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/integrations/test — check saved WhatsApp credentials against Meta
exports.testIntegration = async (req, res) => {
  try {
    const tenantId = getTenantId(req);
    const { provider } = req.body;
    if (provider !== 'WHATSAPP') {
      return res.status(400).json({ success: false, message: 'Connection test is only available for WhatsApp.' });
    }
    const integration = await IntegrationRegistry.findOne({ tenantId, provider }).lean();
    const token = decrypt(integration?.config?.accessToken);
    const phoneId = integration?.config?.phoneNumberId;
    if (!token || !phoneId) {
      return res.status(400).json({ success: false, message: 'WhatsApp is not configured: save the Phone Number ID and Access Token first.' });
    }
    const version = require('../../config/meta').graphVersion();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    let resp;
    try {
      resp = await fetch(
        `https://graph.facebook.com/${version}/${encodeURIComponent(phoneId)}?fields=display_phone_number,verified_name,quality_rating`,
        { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal }
      );
    } finally {
      clearTimeout(timer);
    }
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return res.status(400).json({ success: false, message: data?.error?.message || `Meta returned HTTP ${resp.status}` });
    }
    res.json({
      success: true,
      data: {
        displayPhoneNumber: data.display_phone_number || '',
        verifiedName: data.verified_name || '',
        qualityRating: data.quality_rating || ''
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.name === 'AbortError' ? 'Meta did not respond in time.' : error.message });
  }
};
