'use strict';
// No external network; no production environment; fresh dummy replica set only.
const assert=require('node:assert/strict'), crypto=require('node:crypto'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net');
const mode=process.env.GMS_PREVIEW_MODE, state=process.env.GMS_PREVIEW_STATE, origin=process.env.GMS_PREVIEW_ORIGIN;
assert.equal(process.env.GMS_PREVIEW_NETNS,'1');
assert.ok(['ci','codespaces'].includes(mode));
assert.ok(!Object.entries(os.networkInterfaces()).some(([name,a])=>name!=='lo'&&a?.length),'Non-loopback interface present; launch blocked');
assert.ok(state&&path.isAbsolute(state));
assert.ok(mode==='ci'?origin==='http://127.0.0.1:5050':/^https:\/\/[a-z0-9-]+-5050\.app\.github\.dev$/.test(origin));
const root=path.resolve(__dirname,'..');
process.chdir(root);
for(const name of fs.readdirSync(root)) assert.ok(!name.startsWith('.env'),'Dotenv file present; launch blocked');
Object.assign(process.env,{
  NODE_ENV:'test',GMS_STAGING:'1',STORAGE_PROVIDER:'LOCAL',CACHE_PROVIDER:'memory',QUEUE_PROVIDER:'fallback',
  TELEPHONY_PROVIDER:'Mock Provider',ENABLE_WHATSAPP_NOTIFICATIONS:'false',ENABLE_ECC_PHASE_5A:'false',
  ALLOWED_ORIGINS:origin,BACKEND_URL:origin,JWT_SECRET:crypto.randomBytes(48).toString('hex'),
  INTEGRATION_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),TELEPHONY_WEBHOOK_SECRET:crypto.randomBytes(32).toString('hex'),
  MONGOMS_RUNTIME_DOWNLOAD:'false'
});
const {MongoMemoryReplSet}=require('mongodb-memory-server');
const mongoose=require('mongoose');
mongoose.plugin(require('../src/core/plugins/softDelete.plugin'));
const roles=[
 ['admin','ADMIN','Management',0],['manager','SALES_MANAGER','Sales',3],['exec','SALES_EXEC','Sales',5],
 ['hr','HR','Human Resources',1],['accounts','ACCOUNTS','Accounts',3],['design','DESIGNER','Design & Creative',5],
 ['production-manager','PRODUCTION_MANAGER','Production',3],['production-exec','PRODUCTION_EXEC','Production',5],
 ['service-manager','SERVICE_MANAGER','SERVICE_OPERATIONS',3],['service-exec','SERVICE_EXEC','SERVICE_OPERATIONS',5],
 ['field','FIELD_EXEC','Field',5],['operations','OPERATION_MANAGER','Operations',3],['it','IT','IT',3],
 ['agent','AGENT','Sales',5],['ceo','CEO','Management',1]
];
let mongo,server,relay;
async function main(){
  mongo=await MongoMemoryReplSet.create({replSet:{count:1,dbName:'gms_crm_preview',ip:'127.0.0.1',storageEngine:'wiredTiger'}});
  const uri=mongo.getUri('gms_crm_preview');
  assert.match(uri,/^mongodb:\/\/127\.0\.0\.1:\d+\/gms_crm_preview/);
  process.env.MONGO_URI=uri;
  await require('../src/config/db')();
  await require('../src/services/migration.service').runMigrations();
  const User=require('../src/domains/users/user.model');
  // Keep private Codespaces QA login stable across preview restarts. CI remains disposable.
  const credentialsPath=path.join(state,'credentials.json');
  let password=crypto.randomBytes(24).toString('base64url');
  if (mode === 'codespaces' && fs.existsSync(credentialsPath)) {
    const stat=fs.lstatSync(credentialsPath);
    assert.ok(stat.isFile() && (stat.mode & 0o077) === 0 && stat.uid === process.getuid(),'Preview credential file must be private and owned by the preview user');
    const saved=JSON.parse(fs.readFileSync(credentialsPath,'utf8'));
    assert.ok(typeof saved.password === 'string' && /^[A-Za-z0-9_-]{32}$/.test(saved.password),'Invalid private preview credential file');
    password=saved.password;
  }
  let manager;
  for(let i=0;i<roles.length;i++){
    const [name,role,department,hierarchyLevel]=roles[i];
    const user=await User.create({name:'Preview '+name,username:'preview-'+name,email:name+'@test.local',
      phone:'00000000'+String(i).padStart(2,'0'),role,department,hierarchyLevel,status:'ACTIVE',password,mustChangePassword:false,
      ...(name==='exec'&&manager?{reportingManager:manager._id}:{})});
    if(name==='manager')manager=user;
  }
  if (mode === 'ci') {
    // These fixtures exist only in the throwaway loopback CI database.
    const admin = await User.findOne({ email: 'admin@test.local' });
    const exec = await User.findOne({ email: 'exec@test.local' });
    const ops = await User.findOne({ email: 'operations@test.local' });
    const field = await User.findOne({ email: 'field@test.local' });
    await User.updateOne({ _id: field._id }, { reportingManager: ops._id });
    await User.create({ name: 'QA inactive employee', username: 'preview-inactive', email: 'inactive@test.local', phone: '0000000099',
      role: 'SALES_EXEC', department: 'Sales', hierarchyLevel: 5, status: 'INACTIVE', password, mustChangePassword: false });
    const Order = require('../src/domains/orders/order.model');
    await Order.create({ orderNumber: 'QA-REVIEW-001', clientSnapshot: { name: 'QA synthetic client', company: 'QA synthetic business' },
      salesExec: exec._id, status: 'Confirmed', verificationStatus: 'Verified', orderDate: new Date(),
      lineItems: [{ description: 'QA synthetic service', quantity: 1, unitPrice: 1000, gstRate: 0 }],
      paymentRecords: [{ amount: 500, method: 'Cash', receivedAt: new Date(), receivedBy: exec._id, status: 'Verified', verifiedBy: admin._id }] });
    const AuditLog = require('../src/domains/hr/auditLog.model');
    await AuditLog.create({ action: 'PROFILE_UPDATED', performedBy: admin._id, performedByRole: 'ADMIN', targetEmployee: exec._id, changedFields: ['name', 'password'], previousValue: { password: 'not-a-real-secret' } });
    const Target = require('../src/domains/targets/target.model');
    for (const employee of [field, exec]) await Target.create({ title: 'QA scoped target', branch: 'HQ', department: employee.department, employee: employee._id, role: employee.role,
      targetType: 'Team Performance Target', category: 'Performance', difficultyLevel: 'Junior', period: 'Monthly',
      startDate: new Date(Date.now() - 86400000), endDate: new Date(Date.now() + 86400000 * 30), targetValue: 10, weightage: 10, assignedBy: admin._id });
  }
  fs.writeFileSync(credentialsPath,JSON.stringify({password,accounts:roles.map(([name,role])=>({login:name+'@test.local',role}))},null,2),{mode:0o600});
  const express=require('express'),api=require('../src/app'),app=express(), dist=path.resolve(root,'../frontend/dist');
  assert.ok(fs.existsSync(path.join(dist,'index.html')));
  app.disable('x-powered-by');app.set('trust proxy',1);
  app.use((req,res,next)=>{
    res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
    res.setHeader('X-GMS-Environment','staging-preview');
    res.setHeader('Referrer-Policy','no-referrer');
    // Codespaces rewrites same-origin requests to its loopback proxy. Preserve cross-origin rejection.
    if(mode==="codespaces"&&req.get("host")==="localhost:5050"&&req.get("origin")==="http://localhost:5050"&&req.get("sec-fetch-site")==="same-origin")req.headers.origin=origin;
    if(req.get('origin')&&req.get('origin')!==origin)return res.status(403).json({message:'Staging origin denied'});
    if(/^\/api\/(?:webhooks|auth\/setup)(?:\/|$)/i.test(req.path))return res.status(403).json({message:'Disabled in staging'});
    if(req.path==='/health'||/^\/(?:api|uploads|socket\.io)(?:\/|$)/.test(req.path))return api(req,res,next);
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; frame-src 'self' blob:; form-action 'self'; frame-ancestors 'none'; base-uri 'self'");
    next();
  });
  if (process.env.GMS_WEBSITE_QA_ENABLED === '1') await require('./staging-website-voice-qa.cjs').mount(app, {mode, origin});
  app.use(express.static(dist,{dotfiles:'deny',index:'index.html'}));
  app.get(/.*/,(req,res)=>res.sendFile('index.html',{root:dist,dotfiles:'deny'}));
  await new Promise((resolve,reject)=>{server=app.listen(5050,'127.0.0.1',resolve);server.on('error',reject)});
  if(mode==='codespaces'){
    relay=net.createServer(client=>{
      const upstream=net.connect(5050,'127.0.0.1');
      client.on('error',()=>upstream.destroy());upstream.on('error',()=>client.destroy());
      client.pipe(upstream).pipe(client);
    });
    await new Promise((resolve,reject)=>{relay.listen(path.join(state,'preview.sock'),resolve);relay.on('error',reject)});
  }
  console.log('GMS_PREVIEW_READY');
}
async function stop(){
  relay?.close();server?.close();await mongoose.disconnect();await mongo?.stop();process.exit(0);
}
process.once('SIGTERM',()=>void stop());process.once('SIGINT',()=>void stop());
main().catch(async e=>{console.error('Preview launch failed:',e.message);await mongoose.disconnect().catch(()=>{});await mongo?.stop().catch(()=>{});process.exit(1)});
