'use strict';
// Run only through the isolated preview's Unix socket. Explicit dial mode starts ONE real call.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const state=process.env.GMS_E2E_STATE, mode=process.argv[2];
assert.ok(state?.endsWith('/.local/share/gms-crm-preview'));
assert.equal(process.env.GMS_E2E_ISOLATED,'1');assert.ok(!Object.entries(os.networkInterfaces()).some(([n,a])=>n!=='lo'&&a?.length));
assert.ok(['prepare','dial','recover','sync','followup'].includes(mode),'Use prepare, dial, recover, sync, or followup');
const saved=path.join(state,'exotel-qa-state.json');
let token;
async function request(method,payloadPath,body,useAuth=true,raw=false){
  return new Promise((resolve,reject)=>{
    const data=body===undefined?null:JSON.stringify(body);
    const r=http.request({socketPath:path.join(state,'preview.sock'),path:payloadPath,method,
      headers:{host:'127.0.0.1:5050','content-type':'application/json',...(token&&useAuth?{authorization:'Bearer '+token}:{}),...(data?{'content-length':Buffer.byteLength(data)}:{})},timeout:60000},res=>{
        const a=[];res.on('data',b=>a.push(b));res.on('end',()=>{let buf=Buffer.concat(a),j;try{j=JSON.parse(buf)}catch{}
          resolve({status:res.statusCode,headers:res.headers,json:j,body:raw?buf:null});});
      });r.on('error',reject);r.on('timeout',()=>r.destroy(Error('Request timed out')));r.end(data);
  });
}
const ok=async(method,p,b)=>{const r=await request(method,'/api'+p,b);if(r.status<200||r.status>=300)throw Error('HTTP '+r.status+' '+(r.json?.message||''));return r.json?.data??r.json;};
const pass=(name,detail)=>console.log('QA|PASS|'+name+'|'+detail);
async function main(){
  const h=await request('GET','/health',undefined,false);
  assert.equal(h.headers['x-gms-environment'],'staging-preview');
  const pwd=JSON.parse(fs.readFileSync(path.join(state,'credentials.json'),'utf8')).password;
  const login=await request('POST','/api/auth/login',{login:'admin@test.local',password:pwd},false);
  assert.equal(login.status,200);assert.ok(login.json?.token);token=login.json.token;
  const id=login.json._id;
  if(mode==='prepare'){
    // Never log or commit the consenting real number, and no live clients are imported.
    assert.ok(!fs.existsSync(saved),'Existing QA session; do not create a second one');
    const cfg=JSON.parse(fs.readFileSync(path.join(state,'exotel-trial.json'),'utf8'));
    const lead=await ok('POST','/telecrm/leads',{contactPerson:'QA-EXOTEL-'+Date.now(),companyName:'Synthetic trial call',phone:cfg.to.replace(/^\+91/,''),source:'Manual Entry',remark:'EXOTEL TEST ONLY',assignedEmployee:id});
    assert.ok(lead._id);
    fs.writeFileSync(saved,JSON.stringify({leadId:lead._id}),{mode:0o600,flag:'wx'});pass('QA test lead created','Synthetic lead; no production data');
    return;
  }
  const qa=JSON.parse(fs.readFileSync(saved,'utf8'));
  if(mode==='dial'||mode==='recover'){
    assert.ok(!qa.callId,'Call already recorded; do not dial again');
    const r=await ok('POST','/telecrm/staging-exotel/'+mode,{leadId:qa.leadId,consent:true});
    qa.callId=r.callId;
    fs.writeFileSync(saved,JSON.stringify(qa),{mode:0o600});pass(mode==='recover'?'Actual Exotel call reconciled':'Exotel click-to-call accepted','Provider supplied call SID');
    return;
  }
  assert.ok(qa.callId,'Dial has not completed');
  if(mode==='sync'){
    const s=await ok('POST','/telecrm/staging-exotel/calls/'+qa.callId+'/sync',{});
    console.log('QA|STATUS|Provider|'+JSON.stringify({status:s.status,confirmed:s.providerConfirmed,connected:s.connected,talkSeconds:s.talkDuration,recordingSize:s.recordingSize,callCost:s.price}));
    if(s.providerConfirmed)pass('Provider confirmed call','Terminal result imported from Exotel API');
    if(s.recordingSize>0){
      const rec='/api/telecrm/staging-exotel/calls/'+qa.callId+'/recording';
      const unauthorized=await request('GET',rec,undefined,false);assert.equal(unauthorized.status,401);
      const audio=await request('GET',rec,undefined,true,true);
      assert.equal(audio.status,200);assert.match(audio.headers['content-type'],/audio\/mpeg/);assert.equal(audio.body.length,s.recordingSize);
      pass('Actual provider recording available','Authenticated playback returned '+audio.body.length+' recording bytes');
      pass('Recording privacy','Unauthenticated request rejected');
      const stream=await request('GET','/api/telecrm/calls/'+qa.callId+'/stream',undefined,true,true);
      assert.equal(stream.status,200);assert.equal(crypto.createHash('sha256').update(stream.body).digest('hex'),crypto.createHash('sha256').update(audio.body).digest('hex'));
      pass('Call history playback','Identical actual audio bytes');
    }
    return;
  }
  const detail=(await ok('GET','/telecrm/leads/'+qa.leadId+'/activity')).calls.find(x=>x._id===qa.callId);
  assert.ok(detail,'Actual call record missing');assert.equal(detail.callStatus,'Connected','Call did not connect; do not fabricate disposition');
  const tomorrow=new Date(Date.now()+86400000+19800000).toISOString().slice(0,10);
  await ok('POST','/telecrm/calls/popup',{leadId:qa.leadId,callId:qa.callId,outcome:'Interested',callStatus:'Connected',
    businessDisposition:'Interested',remarks:'Consenting telephony QA test only',followupDate:tomorrow,followupTime:'10:00',interested:true});
  const a=await ok('GET','/telecrm/leads/'+qa.leadId+'/activity');
  assert.ok(a.followups.some(x=>x.status==='Pending'&&x.followupDate===tomorrow&&x.followupTime==='10:00'));
  assert.equal(a.calls.find(x=>x._id===qa.callId).durationSeconds,detail.durationSeconds);
  pass('Follow-up scheduled','Tomorrow 10:00 IST, actual provider duration preserved');
}
main().catch(e=>{console.error('QA|FAIL|'+e.message);process.exitCode=1;});
