/**
 * secretBox.js
 * AES-256-GCM encryption for integration secrets stored in MongoDB
 * (WhatsApp access token, app secret, provider API keys).
 *
 * Key: INTEGRATION_ENCRYPTION_KEY env var (any long random string; it is
 * hashed with SHA-256 to get the 32-byte key). Without it, secrets cannot be
 * saved or read — we never fall back to storing plain text.
 *
 * Stored format: "enc:v1:<iv b64>:<auth tag b64>:<ciphertext b64>"
 */

const crypto = require('crypto');

const PREFIX = 'enc:v1:';

const getKey = () => {
  const raw = process.env.INTEGRATION_ENCRYPTION_KEY;
  if (!raw || raw.length < 16) return null;
  return crypto.createHash('sha256').update(raw).digest();
};

const isConfigured = () => Boolean(getKey());

const isEncrypted = (value) => typeof value === 'string' && value.startsWith(PREFIX);

const encrypt = (plain) => {
  if (plain === undefined || plain === null || plain === '') return '';
  const key = getKey();
  if (!key) throw new Error('INTEGRATION_ENCRYPTION_KEY is not set (min 16 chars); cannot store secrets.');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`;
};

/** Returns the plain value, or '' if missing / undecryptable (wrong key, tampered). */
const decrypt = (stored) => {
  if (!isEncrypted(stored)) return '';
  const key = getKey();
  if (!key) return '';
  try {
    const [ivB64, tagB64, dataB64] = stored.slice(PREFIX.length).split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  } catch (err) {
    console.warn('[secretBox] Could not decrypt a stored secret (wrong key or tampered value).');
    return '';
  }
};

/** Masks a non-secret identifier for display, e.g. "1234…8901". */
const maskId = (value) => {
  const s = String(value || '');
  if (!s) return '';
  if (s.length <= 8) return '••••';
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
};

module.exports = { encrypt, decrypt, isEncrypted, isConfigured, maskId };
