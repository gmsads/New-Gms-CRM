'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const verify = require('./railway-staging-server');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const env = {
  GMS_STAGING: '1', NODE_ENV: 'production',
  RAILWAY_ENVIRONMENT_NAME: 'gms-crm-staging', RAILWAY_GIT_BRANCH: 'staging',
  RAILWAY_ENVIRONMENT_ID: 'mock-environment', EXPECTED_STAGING_ENVIRONMENT_ID: 'mock-environment',
  RAILWAY_PROJECT_ID: 'mock-project', EXPECTED_STAGING_PROJECT_ID: 'mock-project',
  RAILWAY_GIT_REPO_OWNER: 'gmsads', RAILWAY_GIT_REPO_NAME: 'New-Gms-CRM',
  RAILWAY_PUBLIC_DOMAIN: 'gms-crm-staging.up.railway.app',
  ALLOWED_ORIGINS: 'https://gms-crm-staging.up.railway.app',
  BACKEND_URL: 'https://gms-crm-staging.up.railway.app',
  MONGO_URI: 'mongodb://mock:mock@mongodb.railway.internal:27017/gms_crm_staging?authSource=admin',
  STORAGE_PROVIDER: 'LOCAL', CACHE_PROVIDER: 'memory', QUEUE_PROVIDER: 'fallback',
  TELEPHONY_PROVIDER: 'Mock Provider', ENABLE_WHATSAPP_NOTIFICATIONS: 'false', ENABLE_ECC_PHASE_5A: 'false',
  JWT_SECRET: 'fake-0123456789012345678901234',
  INTEGRATION_ENCRYPTION_KEY: 'fake-0123456789012345678901234',
  TELEPHONY_WEBHOOK_SECRET: 'fake-0123456789012345678901234',
};
test('isolated dummy configuration accepted', () => verify(env));
for (const [name, patch] of Object.entries({
  'main branch': { RAILWAY_GIT_BRANCH: 'main' },
  'production environment': { RAILWAY_ENVIRONMENT_NAME: 'production' },
  'wrong environment id': { EXPECTED_STAGING_ENVIRONMENT_ID: 'wrong' },
  'wrong project id': { EXPECTED_STAGING_PROJECT_ID: 'wrong' },
  'wrong repository': { RAILWAY_GIT_REPO_NAME: 'other' },
  'external Mongo': { MONGO_URI: 'mongodb+srv://mock:mock@prod.example.invalid/gms_crm' },
  'wrong database': { MONGO_URI: 'mongodb://mock:mock@mongodb.railway.internal:27017/gms_crm?authSource=admin' },
  'public Mongo': { MONGO_URI: 'mongodb://mock:mock@public.example.invalid:27017/gms_crm_staging?authSource=admin' },
  'additional Mongo options': { MONGO_URI: env.MONGO_URI + '&replicaSet=other' },
  'non-staging origin': { BACKEND_URL: 'https://example.invalid' },
  'outbound WhatsApp': { ENABLE_WHATSAPP_NOTIFICATIONS: 'true' },
  'mail credentials': { SMTP_PASSWORD: 'mock-secret' },
  'R2 credentials': { R2_ACCESS_KEY_ID: 'mock-secret' },
  'empty JWT secret': { JWT_SECRET: '' },
  'remote storage': { STORAGE_PROVIDER: 'R2' }
})) test('reject ' + name, () => assert.throws(() => verify({ ...env, ...patch })));
const frontendGuard = path.resolve(__dirname, '../../frontend/scripts/verify-railway-staging.mjs');
const build = patch => spawnSync(process.execPath, [frontendGuard], {
  env: { ...env, VITE_API_URL: 'https://gms-crm-staging.up.railway.app/api', ...patch }
}).status;
test('frontend staging API accepted', () => assert.equal(build({}), 0));
test('frontend outside API rejected', () => assert.notEqual(build({ VITE_API_URL: 'https://example.invalid/api' }), 0));
test('frontend main branch rejected', () => assert.notEqual(build({ RAILWAY_GIT_BRANCH: 'main' }), 0));
