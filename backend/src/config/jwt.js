/**
 * Single source of truth for the JWT signing secret.
 * Previously the signer fell back to 'gms_secret_2026' while the verifier fell back to
 * 'fallback_secret', so a missing JWT_SECRET broke every login, and the public fallbacks
 * would let anyone forge tokens. Production now refuses to run without a real secret.
 */
const DEV_FALLBACK = 'dev_only_insecure_jwt_secret';

let warned = false;
const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET is not set. Refusing to sign or verify tokens in production.');
  }
  if (!warned) {
    console.warn('[JWT] JWT_SECRET not set — using an insecure development fallback.');
    warned = true;
  }
  return DEV_FALLBACK;
};

module.exports = { getJwtSecret };
