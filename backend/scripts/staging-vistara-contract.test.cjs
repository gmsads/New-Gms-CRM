const {test}=require('node:test');
const assert=require('node:assert/strict');
const {config,request,result,localParts}=require('../src/domains/integration/stagingVistara.contract');
const UUID='12345678-1234-1234-1234-123456789abc',ID='12345678901234567890abcd',LEAD='12345678901234567890abce';
const db='gms_crm_vistara_staging',now=Date.now();
const env={GMS_STAGING:'1',GMS_VISTARA_ENABLED:'1',GMS_VISTARA_VERIFIED_AGENT:'1',GMS_VISTARA_AGENT_MAX_SECONDS:'120',
 GMS_VISTARA_TEST_EXPIRES_AT:new Date(now+3600000).toISOString(),GMS_VISTARA_TEST_PHONE:'9876543210',
 GMS_VISTARA_AGENT_ID:UUID,GMS_VISTARA_TEST_RUN:UUID,GMS_VISTARA_TEST_OWNER_ID:ID,GMS_VISTARA_API_KEY:'fake-key-never-sent'};
const cfg=config(env,db,now);
const data={staging_test:true,call_consent:true,recording_consent:true,test_run:UUID,phone:'9876543210'};
const row={_id:ID,provider:'WEBSITE',status:'added',raw:JSON.stringify(data)};
const lead={_id:LEAD,source:'Website',enquiryRefs:[ID],phone:'9876543210',contactPerson:'Synthetic test',requirement:{type:'Digital Marketing'}};
const job={providerCallId:UUID,intakeId:ID,leadId:LEAD,phone:'+919876543210',maxSeconds:120};
const payload={success:true,event:'call.completed',timestamp:'2027-01-02T10:00:00+05:30',callId:UUID,data:{phone:job.phone,duration:119,status:'completed',
 outcome:'callback',callbackAt:'2027-01-03T11:00:00+05:30',metadata:{crm_intake_id:ID,crm_lead_id:LEAD},
 answers:{'Test lead service, interest, consent and follow-up':'consent=yes; interest=yes'},recordingUrl:'https://media.vistaraai.in/recordings/test.mp3',summary:'Synthetic test only',transcript:'Synthetic test only'}};
test('disabled by default',()=>assert.equal(config({},db,now),null));
test('rejects all non-isolated databases',()=>assert.equal(config(env,'production',now),null));
test('rejects loopback preview even if configured',()=>assert.equal(config({...env,GMS_PREVIEW_NETNS:'1'},db,now),null));
test('approval expires and key is required',()=>{assert.equal(config({...env,GMS_VISTARA_TEST_EXPIRES_AT:new Date(now-1).toISOString()},db,now),null);assert.equal(config({...env,GMS_VISTARA_API_KEY:''},db,now),null)});
test('only verified 120 or 180 second caps',()=>{assert.equal(cfg.maxSeconds,120);assert.equal(config({...env,GMS_VISTARA_AGENT_MAX_SECONDS:'180'},db,now).maxSeconds,180);assert.equal(config({...env,GMS_VISTARA_AGENT_MAX_SECONDS:'181'},db,now),null);assert.equal(config({...env,GMS_VISTARA_VERIFIED_AGENT:'0'},db,now),null)});
test('website destination and dynamic metadata',()=>{const x=request(row,lead,cfg);assert.equal(x.phone,'+919876543210');assert.equal(x.metadata.lead_source,'Website');assert.equal(x.metadata.customer_name,'Synthetic test');assert.equal(x.metadata.requested_service,'Digital Marketing');assert.equal(x.metadata.crm_lead_id,LEAD);assert.equal(x.agentId,UUID)});
test('prior lead, non-website, repeated enquiry rejected',()=>{assert.equal(request({...row,status:'repeat'},lead,cfg),null);assert.equal(request({...row,provider:'META'},lead,cfg),null);assert.equal(request(row,{...lead,enquiryRefs:['other',ID]},cfg),null)});
test('unapproved number or inconsistent lead number rejected',()=>{assert.equal(request({...row,raw:JSON.stringify({...data,phone:'9876543211'})},lead,cfg),null);assert.equal(request(row,{...lead,phone:'9876543211'},cfg),null)});
test('no call without explicit consent and staging test run',()=>{for(const key of ['staging_test','call_consent','recording_consent','test_run']) assert.equal(request({...row,raw:JSON.stringify({...data,[key]:false})},lead,cfg),null)});
test('result belongs to exact call, lead and phone',()=>{assert.equal(result({...payload,callId:'wrong'},job),null);assert.equal(result({...payload,data:{...payload.data,phone:'+919876543211'}},job),null);assert.equal(result({...payload,data:{...payload.data,metadata:{crm_lead_id:'wrong'}}},job),null)});
test('completed recording and exact follow-up mapped',()=>{const r=result(payload,job);assert.equal(r.status,'Connected');assert.equal(r.duration,119);assert.equal(r.recordingUrl,payload.data.recordingUrl);assert.deepEqual(localParts(r.callbackAt),{followupDate:'2027-01-03',followupTime:'11:00'});assert.equal(r.needsReview,false)});
test('opt-out suppresses follow-up',()=>{const r=result({...payload,data:{...payload.data,dnd:true}},job);assert.equal(r.optOut,true);assert.equal(r.callbackAt,null)});
test('unknown or declined consent suppresses recording and transcript',()=>{for(const answers of [{},{'Test lead service, interest, consent and follow-up':'consent=no'}]) {const r=result({...payload,data:{...payload.data,answers}},job);assert.equal(r.recordingUrl,null);assert.equal(r.transcript,'');assert.equal(r.summary,'')}});
test('untrusted recording URL filtered',()=>assert.equal(result({...payload,data:{...payload.data,recordingUrl:'https://media.vistaraai.in.evil.invalid/a.mp3'}},job).recordingUrl,null));
test('no fabricated callback time, overlong call flagged',()=>{for(const callbackAt of [null,'2027-01-03','2027-02-30T11:00:00+05:30']) {const r=result({...payload,data:{...payload.data,callbackAt,duration:181}},job);assert.equal(r.callbackAt,null);assert.equal(r.needsReview,true)}});
test('busy status mapped with no follow-up',()=>{const r=result({...payload,data:{...payload.data,status:'busy',outcome:'busy',duration:0}},job);assert.equal(r.status,'Busy');assert.equal(r.callbackAt,null)});
