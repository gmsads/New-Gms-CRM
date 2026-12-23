/**
 * whatsApp.provider.js
 * Implements Meta Cloud API for WhatsApp Business Messaging.
 * Multi-tenant ready: Accepts provider credentials per tenant or falls back to environment settings.
 */

const NotificationProvider = require('./notificationProvider.interface');
const { graphVersion, GRAPH_URL } = require('../../../config/meta');
const { resolveWhatsAppCredentials } = require('../services/whatsappCredentials.service');

class WhatsAppProvider extends NotificationProvider {
  constructor() {
    super();
    this.apiVersion = graphVersion();
    this.baseUrl = GRAPH_URL;
  }

  // config must already hold resolved credentials ({ accessToken, phoneNumberId }).
  validate(payload, config = {}) {
    if (!config.accessToken || !config.phoneNumberId) {
      // No simulated success in any environment: report "not configured".
      return { valid: false, notConfigured: true, error: config.paused ? 'WhatsApp is paused in the Communication Center.' : 'WhatsApp is not configured (missing Access Token or Phone Number ID).' };
    }

    if (!payload || !payload.to) {
      return { valid: false, error: 'Recipient phone number (to) is required.' };
    }

    return { valid: true };
  }

  formatPayload(data) {
    const { recipientPhone, templateName, language = 'en_US', variables = [] } = data;

    // Convert E.164 (+919876543210) to Meta accepted digits (919876543210)
    const toDigits = String(recipientPhone).replace(/[^\d]/g, '');

    const components = [];
    if (variables && variables.length > 0) {
      components.push({
        type: 'body',
        parameters: variables.map(val => ({
          type: 'text',
          text: String(val !== null && val !== undefined ? val : '-')
        }))
      });
    }

    return {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toDigits,
      type: 'template',
      template: {
        name: templateName,
        language: {
          code: language
        },
        components
      }
    };
  }

  async send(payload, config = {}) {
    const creds = await resolveWhatsAppCredentials(config);
    const validation = this.validate(payload, creds);
    if (!validation.valid) {
      return { success: false, error: validation.error, notConfigured: Boolean(validation.notConfigured), statusCode: 400 };
    }

    const token = creds.accessToken;
    const phoneId = creds.phoneNumberId;
    const url = `${this.baseUrl}/${this.apiVersion}/${encodeURIComponent(phoneId)}/messages`;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      let response;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
      } finally {
        clearTimeout(timer);
      }

      const responseData = await response.json().catch(() => ({}));

      if (!response.ok) {
        return {
          success: false,
          statusCode: response.status,
          error: responseData?.error?.message || 'Meta Cloud API request failed',
          rawResponse: responseData
        };
      }

      const messageId = responseData?.messages?.[0]?.id;
      if (!messageId) {
        return { success: false, statusCode: response.status, error: 'Meta accepted the request but returned no message id', rawResponse: responseData };
      }
      return {
        success: true,
        statusCode: 200,
        messageId,
        rawResponse: responseData
      };
    } catch (err) {
      return {
        success: false,
        statusCode: 500,
        error: err.message || 'Network exception calling Meta Cloud API'
      };
    }
  }

  parseResponse(rawResponse) {
    if (!rawResponse) return { success: false };
    const messageId = rawResponse?.messages?.[0]?.id;
    return {
      success: !!messageId,
      messageId
    };
  }
}

module.exports = new WhatsAppProvider();
