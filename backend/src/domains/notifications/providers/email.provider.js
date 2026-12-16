/**
 * email.provider.js
 * Sends email through the company's own SMTP server (Gmail, Zoho, Outlook, Hostinger, ...).
 * payload: { to, subject, text?, html?, attachments? }
 */

const nodemailer = require('nodemailer');
const NotificationProvider = require('./notificationProvider.interface');
const { resolveSmtp } = require('../services/channelCredentials.service');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const transportFor = (smtp) => nodemailer.createTransport({
  host: smtp.host,
  port: smtp.port,
  secure: smtp.secure,
  requireTLS: smtp.requireTLS,
  auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
  connectionTimeout: 15000,
  greetingTimeout: 15000,
  socketTimeout: 20000,
});

class EmailProvider extends NotificationProvider {
  validate(payload, smtp) {
    if (!smtp?.host || !smtp.fromEmail) return { valid: false, notConfigured: true, error: 'Email is not set up. Save the SMTP settings first.' };
    if (!payload?.to || !String(payload.to).split(',').every((a) => EMAIL_RE.test(a.trim()))) {
      return { valid: false, error: 'Enter a valid email address to send to.' };
    }
    if (!payload.subject) return { valid: false, error: 'An email needs a subject.' };
    return { valid: true };
  }

  formatPayload({ to, subject, text, html, attachments }) {
    return { to, subject, text, html, attachments };
  }

  /** Logs in to the SMTP server without sending anything. */
  async verify(smtp) {
    await transportFor(smtp).verify();
    return true;
  }

  async send(payload, config = {}) {
    const smtp = config.smtp || await resolveSmtp(config.tenantId);
    const check = this.validate(payload, smtp);
    if (!check.valid) return { success: false, error: check.error, notConfigured: Boolean(check.notConfigured), statusCode: 400 };
    try {
      const from = smtp.fromName ? `"${smtp.fromName.replace(/"/g, '')}" <${smtp.fromEmail}>` : smtp.fromEmail;
      const info = await transportFor(smtp).sendMail({
        from,
        replyTo: smtp.replyTo || undefined,
        ...this.formatPayload(payload),
      });
      return { success: true, statusCode: 200, messageId: info.messageId, rawResponse: { response: info.response } };
    } catch (err) {
      return { success: false, statusCode: 502, error: friendlySmtpError(err) };
    }
  }

  parseResponse(raw) {
    return { success: Boolean(raw?.messageId), messageId: raw?.messageId };
  }
}

/** Turns common SMTP failures into a sentence an admin can act on. */
function friendlySmtpError(err) {
  const code = err?.code || '';
  if (code === 'EAUTH') return 'The mail server refused the username or password. For Gmail, use an App Password, not your normal password.';
  if (code === 'ECONNECTION' || code === 'ETIMEDOUT' || code === 'ESOCKET') return `Could not reach the mail server (${err.message}). Check the host, port and security setting.`;
  if (code === 'EENVELOPE') return `The mail server rejected the address: ${err.message}`;
  return err?.message || 'Sending the email failed.';
}

module.exports = new EmailProvider();
module.exports.friendlySmtpError = friendlySmtpError;
