'use strict';
// CI-only, entirely isolated (no non-loopback network interface, no production credentials).
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
if (process.env.CI !== 'true' || process.env.GITHUB_REF !== 'refs/heads/staging' ||
    process.env.GITHUB_REPOSITORY !== 'gmsads/New-Gms-CRM' || process.env.GMS_CI_NETWORK_ISOLATED !== '1') {
  throw Error('Refusing to run outside the staging-only isolated CI environment');
}
if (Object.entries(os.networkInterfaces()).some(([name, addrs]) => name !== 'lo' && addrs?.length)) {
  throw Error('Refusing to run: non-loopback network interface present');
}
const root = path.resolve(__dirname, '..');
process.chdir(root);
for (const name of ['.env','.env.production','.env.development','.env.local']) {
  if (fs.existsSync(path.join(root,name))) throw Error('Refusing dotenv files: '+name);
}
Object.assign(process.env, {
  NODE_ENV:'test', GMS_STAGING:'1', STORAGE_PROVIDER:'LOCAL', CACHE_PROVIDER:'memory',
  QUEUE_PROVIDER:'fallback', TELEPHONY_PROVIDER:'Mock Provider',
  ENABLE_WHATSAPP_NOTIFICATIONS:'false', ENABLE_ECC_PHASE_5A:'false',
  ALLOWED_ORIGINS:'http://127.0.0.1:5050', BACKEND_URL:'http://127.0.0.1:5050',
  JWT_SECRET:crypto.randomBytes(48).toString('hex'),
  INTEGRATION_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),
  TELEPHONY_WEBHOOK_SECRET:crypto.randomBytes(32).toString('hex'),
  MONGOMS_RUNTIME_DOWNLOAD:'false'
});
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const mongoose = require('mongoose');
mongoose.plugin(require('../src/core/plugins/softDelete.plugin'));
const password = crypto.randomBytes(24).toString('base64url');
let mongo, server;
const base='http://127.0.0.1:5050';
const request = async (method, endpoint, token, body) => {
  const res = await fetch(base+endpoint, {
    method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}), signal:AbortSignal.timeout(20000)
  });
  const data=await res.json().catch(()=>null);
  return {status:res.status,data};
};
const summarize = rows => rows.reduce((out,r)=>(out[r.kind]=(out[r.kind]||0)+1,out),{});
async function main() {
  mongo=await MongoMemoryReplSet.create({replSet:{count:1,dbName:'gms_crm_ci',ip:'127.0.0.1',storageEngine:'wiredTiger'}});
  const uri=mongo.getUri('gms_crm_ci');
  assert.match(uri,/^mongodb:\/\/127\.0\.0\.1:\d+\/gms_crm_ci/);
  process.env.MONGO_URI=uri;
  await require('../src/config/db')();
  await require('../src/services/migration.service').runMigrations();
  const User = require('../src/domains/users/user.model');
  const records=[
    ['manager','SALES_MANAGER','Sales',3],['admin','ADMIN','Management',0],
    ['exec','SALES_EXEC','Sales',5],['ravi','SALES_EXEC','Sales',5],
    ['hr','HR','Human Resources',1],['accounts','ACCOUNTS','Accounts',3]
  ];
  let manager;
  for (let i=0;i<records.length;i++) {
    const [name,role,department,hierarchyLevel]=records[i];
    const row=await User.create({name:'CI '+name,username:'ci-'+name,email:name+'@test.local',
      phone:'000000000'+i,role,department,hierarchyLevel,status:'ACTIVE',
      password,mustChangePassword:false,
      ...(['exec','ravi'].includes(name)?{reportingManager:manager._id}:{})});
    if(name==='manager') manager=row;
  }
  const app=require('../src/app');
  await new Promise((resolve,reject)=>{server=app.listen(5050,'127.0.0.1',resolve);server.on('error',reject);});
  const rows=[];
  const health=await request('GET','/health');
  rows.push({module:'health',endpoint:'/health',status:health.status,kind:health.status<400?'PASS':'FAIL'});
  const signIn=await request('POST','/api/auth/login',null,{login:'admin@test.local',password});
  rows.push({module:'auth',endpoint:'/api/auth/login',status:signIn.status,kind:signIn.status===200&&signIn.data?.token?'PASS':'FAIL'});
  assert.equal(signIn.status,200,'Dummy admin login must succeed before module route smoke');
  assert.ok(signIn.data?.token);
  const token=signIn.data.token;
  // Deterministic dummy quotation for parameterized document read endpoint. No sending.
  const admin=await User.findOne({email:'admin@test.local'});
  const Prospect=require('../src/domains/sales/prospects/prospect.model');
  const Quotation=require('../src/domains/sales/quotations/quotation.model');
  const prospect=await Prospect.create({name:'CI Dummy Client',phone:'0000000009',email:'dummy@test.local'});
  const quote=await Quotation.create({quotationId:'CI-DUMMY-Q-001',prospect:prospect._id,executive:admin._id,
    items:[{name:'CI Dummy Item',quantity:1,unitCost:100,totalCost:100}],subtotal:100,totalAmount:100,createdBy:admin._id});
  const appSrc=fs.readFileSync(path.join(root,'src/app.js'),'utf8');
  const pairs=[...appSrc.matchAll(/(?:\[|mountModule\()\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+routes[^'"]*)['"]/g)].map(m=>[m[1],m[2]]);
  pairs.push(['/api/permissions','./api/routes/permission.routes'],['/api/integrations','./api/routes/integration.routes']);
  const seen=new Set();
  for(const [prefix,rel] of pairs) {
    if(seen.has(prefix))continue;seen.add(prefix);
    if (/^\/api\/(?:webhooks|public)(?:\/|$)/.test(prefix)) {
      rows.push({module:prefix,kind:'SKIP_EXTERNAL_OR_PUBLIC'});continue;
    }
    let source;
    try{source=fs.readFileSync(path.resolve(root,'src',rel+'.js'),'utf8');}
    catch{rows.push({module:prefix,kind:'SKIP_ROUTE_DISCOVERY'});continue;}
    const routes=[...source.matchAll(/\brouter\.get\(\s*(['"])(\/[^'"]*)\1/g),...source.matchAll(/\brouter\.route\(\s*(['"])(\/[^'"]*)\1\s*\)\s*\.get\(/g)].map(m=>m[2]).filter(x=>! /[:*?]|setup|oauth|connect|callback|webhook|sync|download|export|\/test(?:\/|$)/i.test(x));
    const suffix=prefix==='/api/documents'?'/quotation/'+quote._id+'/send-info':prefix==='/api/pincode'?'/500079':routes.includes('/')?'/':routes.find(x=>/list|all|dashboard|summary|stats|overview|categories|types|settings|history|profile/i.test(x))||routes[0];
    if(!suffix){rows.push({module:prefix,kind:'SKIP_NO_STATIC_GET'});continue;}
    const endpoint=prefix+(suffix==='/'?'':suffix)+(prefix==='/api/reports/daily-work'?'?date='+new Date().toISOString().slice(0,10):'');
    try {
      const r=await request('GET',endpoint,token);
      const kind=r.status>=500?'FAIL_SERVER':r.status===404?'FAIL_NOT_FOUND':r.status>=400?'NEEDS_FIXTURE_OR_PERMISSION':'PASS';
      rows.push({module:prefix,endpoint,status:r.status,kind});
    } catch { rows.push({module:prefix,endpoint,kind:'FAIL_TIMEOUT_OR_NETWORK'}); }
  }
  for(const row of rows) console.log('CI_MODULE_RESULT '+JSON.stringify(row));
  console.log('CI_MODULE_SUMMARY '+JSON.stringify(summarize(rows)));
  // Run the repository's existing local-only security regression cases.
  const securityExit=await new Promise((resolve,reject)=>{
    const c=spawn(process.execPath,['--test','tests/security/security.test.js'],{
      cwd:root,stdio:'inherit',env:{...process.env,API_BASE:base+'/api',TEST_PASSWORD:password}
    });c.on('error',reject);c.on('exit',n=>resolve(n===null?1:n));
  });
  console.log('CI_SECURITY_EXIT '+securityExit);
  return rows.some(x=>x.kind.startsWith('FAIL'))||securityExit!==0?1:0;
}
main().catch(err=>{console.error('CI_SMOKE_FATAL '+err.message);return 1;}).then(async code=>{
  try{server?.closeAllConnections?.();if(server)await new Promise(r=>server.close(r));await mongoose.disconnect();if(mongo)await mongo.stop();}
  finally{process.exit(code);}
});
