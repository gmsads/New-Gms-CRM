'use strict';
// Railway staging launcher. Fail closed before loading the CRM, migrations or database.
const fs = require('node:fs');
const path = require('node:path');

function verifyRailwayStaging(env) {
  const reject = key => { throw new Error('Railway staging configuration rejected: ' + key); };
  for (const [key, expected] of Object.entries({
    GMS_STAGING: '1', NODE_ENV: 'production',
    RAILWAY_ENVIRONMENT_NAME: 'gms-crm-staging', RAILWAY_GIT_BRANCH: 'staging',
    STORAGE_PROVIDER: 'LOCAL', CACHE_PROVIDER: 'memory', QUEUE_PROVIDER: 'fallback',
    TELEPHONY_PROVIDER: 'Mock Provider', ENABLE_WHATSAPP_NOTIFICATIONS: 'false',
    ENABLE_ECC_PHASE_5A: 'false'
  })) if (env[key] !== expected) reject(key);
  if (!env.RAILWAY_ENVIRONMENT_ID || env.RAILWAY_ENVIRONMENT_ID !== env.EXPECTED_STAGING_ENVIRONMENT_ID) reject('environment id');
  if (!env.RAILWAY_PROJECT_ID || env.RAILWAY_PROJECT_ID !== env.EXPECTED_STAGING_PROJECT_ID) reject('project id');
  if (String(env.RAILWAY_GIT_REPO_OWNER || '').toLowerCase() !== 'gmsads' ||
      String(env.RAILWAY_GIT_REPO_NAME || '').toLowerCase() !== 'new-gms-crm') reject('repository');
  if (!/^[a-z0-9-]+\.up\.railway\.app$/.test(env.RAILWAY_PUBLIC_DOMAIN || '')) reject('public domain');
  const origin = 'https://' + env.RAILWAY_PUBLIC_DOMAIN;
  if (env.ALLOWED_ORIGINS !== origin || env.BACKEND_URL !== origin) reject('staging origins');
  let mongo;
  try { mongo = new URL(env.MONGO_URI); } catch { reject('MONGO_URI'); }
  if (mongo.protocol !== 'mongodb:' || mongo.hostname !== 'mongodb.railway.internal' ||
      mongo.port !== '27017' || mongo.pathname !== '/gms_crm_staging' ||
      !mongo.username || !mongo.password || mongo.hash ||
      mongo.searchParams.get('authSource') !== 'admin' ||
      [...mongo.searchParams.keys()].some(k => k !== 'authSource') ||
      mongo.searchParams.getAll('authSource').length !== 1) reject('private staging MongoDB URI');
  for (const key of ['JWT_SECRET', 'INTEGRATION_ENCRYPTION_KEY', 'TELEPHONY_WEBHOOK_SECRET']) {
    if (!env[key] || env[key].length < 24) reject(key);
  }
  // No production providers, tokens or mail credentials may be configured in this test service.
  for (const key of Object.keys(env)) {
    if (/^(R2_|AWS_|SMTP_|META_|WHATSAPP_|TWILIO_|MSG91_|EXOTEL_|WATI_|FACEBOOK_|REDIS_|ANTHROPIC_API_KEY$|GOOGLE_ADS_|BREVO_|SENDGRID_)/.test(key) && env[key]) reject(key);
  }
}

module.exports = verifyRailwayStaging;
if (require.main === module) {
  try {
    verifyRailwayStaging(process.env);
    for (const name of ['.env', '.env.production', '.env.development', '.env.local']) {
      if (fs.existsSync(path.resolve(__dirname, '..', name)) || fs.existsSync(path.resolve(process.cwd(), name))) {
        throw new Error('Staging refuses dotenv files');
      }
    }
    process.env.GMS_RAILWAY_STAGING = '1';
    require('./server');
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
