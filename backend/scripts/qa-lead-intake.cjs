'use strict';
// Offline integration QA. Uses a BRAND NEW memory database and refuses any non-loopback network.
const assert=require('node:assert/strict'),os=require('node:os'),crypto=require('node:crypto');
assert.equal(process.env.GMS_PREVIEW_NETNS,'1');
assert.ok(!Object.entries(os.networkInterfaces()).some(([name,a])=>name!=='lo'&&a?.length),'Network isolation required');
assert.ok(!process.env.MONGO_URI && !process.env.MONGODB_URI,'Refuse pre-existing database config');
process.env.NODE_ENV='test';process.env.GMS_STAGING='1';process.env.MONGOMS_RUNTIME_DOWNLOAD='false';
process.env.INTEGRATION_ENCRYPTION_KEY=crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET=crypto.randomBytes(32).toString('hex');
const {MongoMemoryServer}=require('mongodb-memory-server'),mongoose=require('mongoose');
const {LEAD_SOURCES}=require('../src/domains/integration/leadSources');
const {encrypt}=require('../src/utils/secretBox');
const Registry=require('../src/domains/integration/models/integrationRegistry.model');
const Intake=require('../src/domains/integration/models/leadIntake.model');
const Lead=require('../src/domains/telecrm/models/lead.model');
const {save,work}=require('../src/domains/integration/leadIntake.service');
let mongo,pass=0,fail=0;
async function check(name,fn){try{await fn();pass++;console.log('INTAKE|PASS|'+name)}catch(e){fail++;console.log('INTAKE|FAIL|'+name+'|'+String(e.message).slice(0,200))}}
const phone=i=>'+1 202 555 01'+String(i).padStart(2,'0');
const email=i=>'qa-'+i+'@example.test';
async function ingest(provider,id,data,expected='added'){
 const row=await save(provider,data,{externalId:id});assert.ok(row,'New intake not saved');
 await work(row);const stored=await Intake.findById(row._id).lean();assert.equal(stored.status,expected,stored.why);
 return stored;
}
async function main(){
 mongo=await MongoMemoryServer.create({instance:{dbName:'gms_qa_intake',ip:'127.0.0.1'}});
 const uri=mongo.getUri('gms_qa_intake');assert.match(uri,/^mongodb:\/\/127\.0\.0\.1:\d+\/gms_qa_intake/);
 await mongoose.connect(uri);
 await Registry.init();await Lead.init();await Intake.init();
 for(const provider of Object.keys(LEAD_SOURCES))await Registry.create({provider,tenantId:null,status:'CONNECTED',isActive:true,config:{webhookSecret:encrypt('synthetic-secret-only')}});
 let website;
 const fixtures=[
 ['WEBSITE','QA-W',{name:'QA Website',phone:phone(1),email:email(1),message:'QA banner'},'Website'],
 ['INDIAMART_LEADS','QA-I',{SENDER_NAME:'QA IndiaMART',SENDER_MOBILE:phone(2),SENDER_EMAIL:email(2),QUERY_PRODUCT_NAME:'QA banner'},'IndiaMart'],
 ['JUSTDIAL','QA-J',{customername:'QA Justdial',mobile:phone(3),email:email(3)},'Justdial'],
 ['SULEKHA','QA-S',{customername:'QA Sulekha',mobile:phone(4),email:email(4)},'Sulekha'],
 ['TRADEINDIA','QA-T',{buyername:'QA TradeIndia',mobile:phone(5),email:email(5)},'TradeIndia'],
 ['GOOGLE_ADS','QA-G',{lead_id:'QA-G',user_column_data:[{column_id:'FULL_NAME',string_value:'QA Google'},{column_id:'PHONE_NUMBER',string_value:phone(6)},{column_id:'EMAIL',string_value:email(6)}]},'Google Ads'],
 ...[['fb','Facebook',7],['ig','Instagram',8]].map(([platform,source,i])=>['FACEBOOK_LEAD_ADS','QA-M-'+platform,{id:'QA-M-'+platform,platform,field_data:[{name:'full_name',values:['QA '+source]},{name:'phone_number',values:[phone(i)]},{name:'email',values:[email(i)]}]},source])
 ];
 for(const [provider,id,data,source] of fixtures)await check(source+' creates an unassigned, New lead',async()=>{
  const row=await ingest(provider,id,data);const lead=await Lead.findById(row.lead).lean();assert.ok(lead);assert.equal(lead.source,source);assert.equal(lead.currentStatus,'New');assert.equal(lead.assignedEmployee,null);assert.equal(lead.priority,'High');if(provider==='WEBSITE')website=lead;
 });
 await check('repeat provider event is not saved twice',async()=>{assert.equal(await save('WEBSITE',fixtures[0][2],{externalId:'QA-W'}),null);});
 await check('repeat enquiry adds to same lead by phone',async()=>{assert.ok(website);const row=await ingest('JUSTDIAL','QA-repeat',{name:'QA repeat',phone:phone(1),email:email(1)},'repeat');assert.equal(String(row.lead),String(website._id));assert.equal(await Lead.countDocuments({phone:website.phone}),1);});
 await check('later phone upgrades email-only enquiry, same lead retained',async()=>{const first=await ingest('WEBSITE','QA-email-only',{name:'QA email only',email:email(9)});const second=await ingest('WEBSITE','QA-email-phone',{name:'QA email only',email:email(9),phone:phone(9)},'repeat');assert.equal(String(first.lead),String(second.lead));const lead=await Lead.findById(first.lead);assert.equal(lead.phone,'+12025550109');assert.equal(await Lead.countDocuments({email:email(9)}),1);});
 await check('Google provider test payload never creates real lead',async()=>{const n=await Lead.countDocuments();await ingest('GOOGLE_ADS','QA-G-test',{is_test:true,lead_id:'QA-G-test',user_column_data:[]},'test');assert.equal(await Lead.countDocuments(),n);});
 await check('unreadable enquiry retained for review',async()=>{const n=await Lead.countDocuments();await ingest('WEBSITE','QA-unreadable',{unmapped:'QA sample'},'check');assert.equal(await Lead.countDocuments(),n);});
 await check('paused source receives but does not create lead',async()=>{await Registry.updateOne({provider:'WEBSITE'},{$set:{isActive:false}});const n=await Lead.countDocuments();await ingest('WEBSITE','QA-paused',{name:'QA paused',phone:phone(10)},'paused');assert.equal(await Lead.countDocuments(),n);});
 console.log('INTAKE|SUMMARY|'+JSON.stringify({pass,fail}));
 if(fail)process.exitCode=1;
}
main().catch(e=>{console.error('INTAKE FATAL',e.message);process.exitCode=1}).finally(async()=>{await new Promise(r=>setTimeout(r,2300));await mongoose.disconnect();await mongo?.stop();});
