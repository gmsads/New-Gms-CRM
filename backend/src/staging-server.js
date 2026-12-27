'use strict';

// Run only from the isolated Render staging service. Never fall back to production.
function verifyStaging(env) {
  const fail = (key) => { throw new Error('Staging configuration rejected: ' + key); };
  if (env.GMS_STAGING !== '1') fail('GMS_STAGING');
  if (env.NODE_ENV !== 'production') fail('NODE_ENV');
  let mongo;
  try { mongo = new URL(env.MONGO_URI); } catch { fail('MONGO_URI'); }
  if (mongo.protocol !== 'mongodb+srv:' ||
      !/^gms-crm-staging-cluster\.[a-z0-9]+\.mongodb\.net$/i.test(mongo.hostname) ||
      mongo.hostname !== env.STAGING_MONGO_HOST ||
      mongo.pathname !== '/gms_crm_staging' ||
      mongo.username !== 'gms_crm_staging_app' ||
      !mongo.password ||
      mongo.searchParams.has('dbName')) fail('MONGO_URI or STAGING_MONGO_HOST');
  const renderOrigin = (value, prefix, key) => {
    let url;
    try { url = new URL(value); } catch { fail(key); }
    if (url.protocol !== 'https:' || !url.hostname.startsWith(prefix) ||
        !url.hostname.endsWith('.onrender.com') || url.origin !== value) fail(key);
  };
  renderOrigin(env.BACKEND_URL, 'gms-crm-staging-api', 'BACKEND_URL');
  renderOrigin(env.ALLOWED_ORIGINS, 'gms-crm-staging-web', 'ALLOWED_ORIGINS');
  for (const [key, value] of Object.entries({
    STORAGE_PROVIDER: 'LOCAL', CACHE_PROVIDER: 'memory', QUEUE_PROVIDER: 'fallback',
    TELEPHONY_PROVIDER: 'Mock Provider', ENABLE_WHATSAPP_NOTIFICATIONS: 'false',
    ENABLE_ECC_PHASE_5A: 'false'
  })) if (env[key] !== value) fail(key);
  for (const key of ['JWT_SECRET', 'INTEGRATION_ENCRYPTION_KEY', 'TELEPHONY_WEBHOOK_SECRET']) {
    if (!env[key] || env[key].length < 24) fail(key);
  }
}

module.exports = verifyStaging;
if (require.main === module) {
  try {
    verifyStaging(process.env);
    const fs = require('fs');
    const path = require('path');
    for (const file of ['.env', '.env.production', '.env.development']) {
      if (fs.existsSync(path.resolve(__dirname, '..', file))) {
        throw new Error('Staging refuses dotenv files: ' + file);
      }
    }
    require('./server');
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
