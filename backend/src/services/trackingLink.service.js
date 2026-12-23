/**
 * trackingLink.service.js
 * The private link where a client sees how their order is going, without logging in.
 * It has its own signature, so it can never open a quotation or invoice (which show prices),
 * and a document link can never open this page.
 */
const crypto = require('crypto');
const { appBaseUrl } = require('./documentLink.service');

const MAC_LENGTH = 22; // 132 bits: short enough for a message, far too long to guess

const macFor = (id) => {
  const secret = process.env.DOC_LINK_SECRET || process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set, so tracking links cannot be signed.');
  return crypto.createHmac('sha256', `track-link:${secret}`).update(String(id)).digest('base64url').slice(0, MAC_LENGTH);
};

const createTrackToken = (orderId) => `${orderId}${macFor(orderId)}`;

/** The order id for a genuine token, or null. */
const readTrackToken = (token) => {
  const t = String(token || '');
  if (!/^[a-f0-9]{24}[A-Za-z0-9_-]{22}$/.test(t)) return null;
  const id = t.slice(0, 24);
  return crypto.timingSafeEqual(Buffer.from(t.slice(24)), Buffer.from(macFor(id))) ? id : null;
};

const trackUrl = (orderId, req) => `${appBaseUrl(req)}/t/${createTrackToken(orderId)}`;

module.exports = { createTrackToken, readTrackToken, trackUrl };
