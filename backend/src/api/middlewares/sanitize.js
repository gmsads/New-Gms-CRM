/**
 * Request body sanitizer (replaces the disabled express-mongo-sanitize, which breaks on Express 5).
 *
 * Removes, at any depth:
 *   - keys starting with "$" (Mongo operators such as $ne, $gt, $where, $set)
 *   - "__proto__", "constructor" and "prototype" keys (prototype pollution)
 * Dotted keys like "billingAddress.city" are kept: some screens send them on purpose.
 *
 * Query strings need no sanitizing: Express 5 uses the "simple" parser, which never builds
 * nested objects, so ?status[$ne]=x arrives as a plain string key.
 */
const BLOCKED = new Set(['__proto__', 'constructor', 'prototype']);

const sanitize = (value, depth = 0) => {
  if (depth > 50 || value === null || typeof value !== 'object') return value;
  if (Buffer.isBuffer(value) || value instanceof Date) return value;
  if (Array.isArray(value)) return value.map((v) => sanitize(v, depth + 1));
  const out = {};
  for (const key of Object.keys(value)) {
    // Also catches dotted paths such as "a.__proto__.b" (Mongoose update-casting pollution advisory).
    if (key.startsWith('$') || key.split('.').some((part) => BLOCKED.has(part) || part.startsWith('$'))) continue;
    out[key] = sanitize(value[key], depth + 1);
  }
  return out;
};

const sanitizeBody = (req, res, next) => {
  if (req.body && typeof req.body === 'object') req.body = sanitize(req.body);
  next();
};

module.exports = { sanitize, sanitizeBody };
