'use strict';
// Staging only: verify the actual Render service, branch, origin and Atlas URI
// BEFORE loading application modules, migrations, or connecting to any database.
const fs = require('node:fs');
const path = require('node:path');
function verify(env) {
  const fail = key => { throw new Error('Render staging configuration rejected: ' + key); };
  for (const [key, val] of Object.entries({
    RENDER:'true', RENDER_GIT_BRANCH:'staging', RENDER_SERVICE_TYPE:'web',
    RENDER_SERVICE_NAME:'gms-crm-staging-medilax', GMS_STAGING:'1',
    NODE_ENV:'production', STORAGE_PROVIDER:'LOCAL', CACHE_PROVIDER:'memory',
    QUEUE_PROVIDER:'fallback', TELEPHONY_PROVIDER:'Mock Provider',
    ENABLE_WHATSAPP_NOTIFICATIONS:'false', ENABLE_ECC_PHASE_5A:'false'
  })) if (env[key] !== val) fail(key);
  if (String(env.RENDER_GIT_REPO_SLUG).toLowerCase() !== 'gmsads/new-gms-crm') fail('repository');
  if (env.IS_PULL_REQUEST !== 'false') fail('preview');
  let origin, mongo;
  try { origin = new URL(env.RENDER_EXTERNAL_URL); mongo = new URL(env.MONGO_URI); }
  catch { fail('URL'); }
  if (origin.protocol !== 'https:' || !/^gms-crm-staging-medilax(?:-[a-z0-9]+)?\.onrender\.com$/.test(origin.hostname) ||
      origin.origin !== env.RENDER_EXTERNAL_URL || origin.hostname !== env.RENDER_EXTERNAL_HOSTNAME) fail('Render origin');
  if (mongo.protocol !== 'mongodb+srv:' || !/^gms-crm-staging-cluster\.[a-z0-9]+\.mongodb\.net$/.test(mongo.hostname) ||
      mongo.hostname !== env.STAGING_MONGO_HOST || mongo.username !== 'gms_crm_staging_app' || !mongo.password ||
      mongo.pathname !== '/gms_crm_vistara_staging' || mongo.port || mongo.hash) fail('isolated Atlas URI');
  const allowed = {retryWrites:['true'],w:['majority'],appName:['gms-crm-staging-cluster'],authSource:['admin']};
  for (const [key,value] of mongo.searchParams) if (!allowed[key]?.includes(value) || mongo.searchParams.getAll(key).length !== 1) fail('Mongo option');
  for (const key of ['JWT_SECRET','INTEGRATION_ENCRYPTION_KEY','TELEPHONY_WEBHOOK_SECRET','STAGING_ADMIN_PASSWORD']) {
    if (!env[key] || env[key].length < 24) fail(key);
  }
  // The initial deployment is offline for outbound integrations. Enablement
  // requires a separately verified provider and consenting, allowlisted test.
  if (env.GMS_VISTARA_ENABLED !== '0') fail('outbound provider must be disabled for initial deployment');
  for (const key of Object.keys(env)) {
    if (/^(R2_|AWS_|SMTP_|META_|WHATSAPP_|TWILIO_|MSG91_|EXOTEL_|WATI_|FACEBOOK_|REDIS_|ANTHROPIC_API_KEY$|GOOGLE_ADS_|BREVO_|SENDGRID_|GMS_VISTARA_API_KEY$)/.test(key) && env[key]) fail(key);
  }
  return origin.origin;
}
module.exports = verify;
async function run() {
  const origin = verify(process.env);
  for (const name of ['.env','.env.production','.env.development','.env.local']) {
    for (const dir of [path.resolve(__dirname,'..'),path.resolve(__dirname,'../..'),process.cwd()]) {
      if (fs.existsSync(path.join(dir,name))) throw new Error('Staging refuses dotenv files');
    }
  }
  // Use the existing single-origin test app wrapper: no public setup or webhooks.
  process.env.GMS_RAILWAY_STAGING='1';
  process.env.ALLOWED_ORIGINS=origin;
  process.env.BACKEND_URL=origin;
  const mongoose=require('mongoose');
  await mongoose.connect(process.env.MONGO_URI,{serverSelectionTimeoutMS:15000});
  try {
    if (mongoose.connection.name !== 'gms_crm_vistara_staging') throw new Error('Unexpected database');
    const users=mongoose.connection.collection('users');
    // Seed before compiling application models; never reset or delete records.
    if (await users.countDocuments() === 0) {
      const bcrypt=require('bcryptjs');
      const now=new Date();
      await users.updateOne({username:'emp-0001'},{$setOnInsert:{
        name:'Staging Admin',username:'emp-0001',email:'admin@test.local',
        phone:'0000000000',password:await bcrypt.hash(process.env.STAGING_ADMIN_PASSWORD,12),role:'ADMIN',
        department:'Management',status:'ACTIVE',hierarchyLevel:0,mustChangePassword:true,
        notificationsEnabled:false,createdAt:now,updatedAt:now
      }},{upsert:true});
    }
  } finally { await mongoose.disconnect(); }
  delete process.env.STAGING_ADMIN_PASSWORD;
  require('./server');
}
if(require.main===module) run().catch(()=>{console.error('Render isolated staging startup failed; check guarded settings and DB access.');process.exit(1);});
