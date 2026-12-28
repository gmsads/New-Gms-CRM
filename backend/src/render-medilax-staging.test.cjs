'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const verify=require('./render-medilax-staging-server');
const env={RENDER:'true',RENDER_GIT_BRANCH:'staging',RENDER_GIT_REPO_SLUG:'gmsads/New-Gms-CRM',
RENDER_SERVICE_TYPE:'web',RENDER_SERVICE_NAME:'gms-crm-staging-medilax',IS_PULL_REQUEST:'false',
RENDER_EXTERNAL_URL:'https://gms-crm-staging-medilax.onrender.com',RENDER_EXTERNAL_HOSTNAME:'gms-crm-staging-medilax.onrender.com',
GMS_STAGING:'1',NODE_ENV:'production',STORAGE_PROVIDER:'LOCAL',CACHE_PROVIDER:'memory',QUEUE_PROVIDER:'fallback',
TELEPHONY_PROVIDER:'Mock Provider',ENABLE_WHATSAPP_NOTIFICATIONS:'false',ENABLE_ECC_PHASE_5A:'false',
STAGING_MONGO_HOST:'gms-crm-staging-cluster.test123.mongodb.net',
MONGO_URI:'mongodb+srv://gms_crm_staging_app:mock@gms-crm-staging-cluster.test123.mongodb.net/gms_crm_vistara_staging?retryWrites=true&w=majority',
JWT_SECRET:'test-only-secret-01234567890',INTEGRATION_ENCRYPTION_KEY:'test-only-secret-01234567890',
TELEPHONY_WEBHOOK_SECRET:'test-only-secret-01234567890',STAGING_ADMIN_PASSWORD:'test-only-secret-01234567890',
GMS_VISTARA_ENABLED:'0'};
test('accept isolated configuration',()=>assert.equal(verify(env),env.RENDER_EXTERNAL_URL));
for (const [label,patch] of Object.entries({
  'main branch':{RENDER_GIT_BRANCH:'main'},'other repo':{RENDER_GIT_REPO_SLUG:'gmsads/other'},
  'other service':{RENDER_SERVICE_NAME:'production'},'pull request':{IS_PULL_REQUEST:'true'},
  'wrong Atlas host':{STAGING_MONGO_HOST:'prod.example.invalid'},
  'wrong DB':{MONGO_URI:env.MONGO_URI.replace('gms_crm_vistara_staging','gms_crm')},
  'production URI':{MONGO_URI:'mongodb+srv://root:mock@prod.example.invalid/gms_crm'},
  'wrong user':{MONGO_URI:env.MONGO_URI.replace('gms_crm_staging_app','root')},
  'db override':{MONGO_URI:env.MONGO_URI+'&dbName=gms_crm'},
  'TLS override':{MONGO_URI:env.MONGO_URI+'&tls=false'},
  'production domain':{RENDER_EXTERNAL_URL:'https://crm.globalmarketingsolutions.in'},
  'external mail':{SMTP_PASSWORD:'mock'},'remote upload':{STORAGE_PROVIDER:'R2'},
  'Vistara enabled prematurely':{GMS_VISTARA_ENABLED:'1'},'API key premature':{GMS_VISTARA_API_KEY:'mock'},
  'weak secret':{JWT_SECRET:'short'}
})) test('reject '+label,()=>assert.throws(()=>verify({...env,...patch})));
