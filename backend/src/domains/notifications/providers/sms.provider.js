/**
 * sms.provider.js
 * Sends SMS through one of the supported gateways:
 *   MSG91      - Indian DLT route (sender ID + DLT template id)
 *   FAST2SMS   - Indian DLT route ("dlt_manual": sender ID, entity id, template id)
 *   TWILIO     - international (Account SID + Auth Token, sender = Twilio number)
 * payload: { to, message }
 */

const NotificationProvider = require('./notificationProvider.interface');
const { resolveSms } = require('../services/channelCredentials.service');

const GATEWAYS = ['MSG91', 'FAST2SMS', 'TWILIO'];

// Indian numbers may be typed as 10 digits; add the 91 country code.
const toDigits = (phone) => {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length === 10 ? `91${d}` : d;
};

const withTimeout = async (url, options) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

class SmsProvider extends NotificationProvider {
  validate(payload, sms) {
    if (!sms?.apiKey || !GATEWAYS.includes(sms.gateway)) return { valid: false, notConfigured: true, error: 'SMS is not set up. Save the gateway settings first.' };
    if (!sms.senderId) return { valid: false, notConfigured: true, error: 'SMS needs a sender ID (or Twilio number).' };
    if (sms.gateway === 'TWILIO' && !sms.accountSid) return { valid: false, notConfigured: true, error: 'Twilio needs the Account SID.' };
    const digits = toDigits(payload?.to);
    if (digits.length < 10 || digits.length > 15) return { valid: false, error: 'Enter a valid mobile number.' };
    if (!payload.message) return { valid: false, error: 'The SMS text is empty.' };
    return { valid: true };
  }

  formatPayload({ to, message }) {
    return { to: toDigits(to), message: String(message) };
  }

  async send(payload, config = {}) {
    const sms = config.sms || await resolveSms(config.tenantId);
    const check = this.validate(payload, sms);
    if (!check.valid) return { success: false, error: check.error, notConfigured: Boolean(check.notConfigured), statusCode: 400 };
    const { to, message } = this.formatPayload(payload);
    try {
      if (sms.gateway === 'MSG91') return await this.sendMsg91(sms, to, message);
      if (sms.gateway === 'FAST2SMS') return await this.sendFast2Sms(sms, to, message);
      return await this.sendTwilio(sms, to, message);
    } catch (err) {
      return { success: false, statusCode: 502, error: err.name === 'AbortError' ? 'The SMS gateway did not respond in time.' : err.message };
    }
  }

  async sendMsg91(sms, to, message) {
    const body = { sender: sms.senderId, route: '4', country: '91', DLT_TE_ID: sms.dltTemplateId || undefined, sms: [{ message, to: [to] }] };
    const res = await withTimeout('https://api.msg91.com/api/v2/sendsms', {
      method: 'POST',
      headers: { authkey: sms.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.type === 'error') return { success: false, statusCode: res.status || 400, error: data.message || `MSG91 returned HTTP ${res.status}`, rawResponse: data };
    return { success: true, statusCode: 200, messageId: data.message || '', rawResponse: data };
  }

  async sendFast2Sms(sms, to, message) {
    const body = {
      route: 'dlt_manual',
      sender_id: sms.senderId,
      message,
      template_id: sms.dltTemplateId || undefined,
      entity_id: sms.dltEntityId || undefined,
      numbers: to.replace(/^91(?=\d{10}$)/, ''),
    };
    const res = await withTimeout('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: { authorization: sms.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.return === false) {
      const msg = Array.isArray(data.message) ? data.message.join(' ') : data.message;
      return { success: false, statusCode: res.status || 400, error: msg || `Fast2SMS returned HTTP ${res.status}`, rawResponse: data };
    }
    return { success: true, statusCode: 200, messageId: data.request_id || '', rawResponse: data };
  }

  async sendTwilio(sms, to, message) {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sms.accountSid)}/Messages.json`;
    const res = await withTimeout(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${sms.accountSid}:${sms.apiKey}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: `+${to}`, From: sms.senderId, Body: message }).toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { success: false, statusCode: res.status, error: data.message || `Twilio returned HTTP ${res.status}`, rawResponse: data };
    return { success: true, statusCode: 200, messageId: data.sid || '', rawResponse: { sid: data.sid, status: data.status } };
  }

  parseResponse(raw) {
    return { success: Boolean(raw), messageId: raw?.sid || raw?.request_id || raw?.message };
  }
}

module.exports = new SmsProvider();
module.exports.GATEWAYS = GATEWAYS;
