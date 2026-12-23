/**
 * documentLink.service.js
 * Signed links that let a client open one quotation or invoice without logging in.
 * The link carries the document type, id and an expiry, signed with HMAC-SHA256,
 * so it cannot be changed to open a different document.
 */

const crypto = require('crypto');

const LINK_DAYS = Number(process.env.DOC_LINK_DAYS) || 90;
const TYPES = ['quotation', 'invoice'];

const secret = () => {
  const s = process.env.DOC_LINK_SECRET || process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET is not set, so client links cannot be signed.');
  return `doc-link:${s}`;
};

const b64 = (buf) => Buffer.from(buf).toString('base64url');
const sign = (body) => crypto.createHmac('sha256', secret()).update(body).digest('base64url');

/** Token for one document; valid for LINK_DAYS days. */
const createToken = (type, id) => {
  if (!TYPES.includes(type)) throw new Error('Unknown document type.');
  const body = b64(JSON.stringify({ t: type, i: String(id), e: Date.now() + LINK_DAYS * 864e5 }));
  return `${body}.${sign(body)}`;
};

/** { type, id } for a valid token, or null when it is changed, broken or expired. */
const readToken = (token) => {
  const [body, mac] = String(token || '').split('.');
  if (!body || !mac) return null;
  const expected = sign(body);
  if (mac.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!TYPES.includes(data.t) || !data.i || !(data.e > Date.now())) return null;
    return { type: data.t, id: data.i };
  } catch {
    return null;
  }
};

/** Where the CRM website lives, for building links clients can open. */
const appBaseUrl = (req) => {
  const fromEnv = process.env.PUBLIC_APP_URL || process.env.FRONTEND_URL;
  if (fromEnv) return fromEnv.replace(/\/+$/, '');
  // The Origin header is client-controlled: use it only when it is one of our own sites,
  // so a crafted request cannot make the CRM send clients a link to another domain.
  const allowed = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
  const origin = String(req?.get?.('origin') || '').replace(/\/+$/, '');
  const ownSites = [...allowed, 'https://crm.globalmarketingsolutions.in']; // same defaults as app.js CORS
  if (origin && (ownSites.includes(origin) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) return origin;
  // Automatic messages have no request to read the address from.
  if (process.env.NODE_ENV === 'production') return 'https://crm.globalmarketingsolutions.in';
  const first = allowed[0] || '';
  return (first || 'http://localhost:5173').replace(/\/+$/, '');
};

const linkFor = (req, type, id) => `${appBaseUrl(req)}/d/${createToken(type, id)}`;

module.exports = { createToken, readToken, linkFor, appBaseUrl, LINK_DAYS, TYPES };
