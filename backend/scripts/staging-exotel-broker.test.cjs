'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {createBroker}=require('./staging-exotel-broker.cjs');
const config={from:'9000000001',to:'9000000002',callerId:'04000000000',accountSid:'synthetic-trial',host:'api.in.exotel.com',key:'synthetic-key',token:'synthetic-token',recordingConsent:true};
const sid='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const mockJSON=Call=>new Response(JSON.stringify({Call}),{headers:{'Content-Type':'application/json'}});
const temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'exotel-broker-test-'));
test('one call only, exact consented number, no external network',async()=>{
  const state=temp();let fetched=[];
  try{
    const fetcher=async(url,opt)=>{fetched.push({url,opt});return mockJSON({Sid:sid,Status:'in-progress'});};
    const {handler}=createBroker({config,state,fetcher});
    await assert.rejects(handler('POST','/dial',{to:'9000000003',consent:true}),{status:403});
    await assert.rejects(handler('POST','/dial',{to:config.to,consent:false}),{status:400});
    assert.equal(fetched.length,0);
    const result=await handler('POST','/dial',{to:config.to,consent:true});
    assert.equal(result.sid,sid);assert.equal(fetched.length,1);
    assert.equal(fetched[0].url,'https://api.in.exotel.com/v1/Accounts/synthetic-trial/Calls/connect');
    const params=fetched[0].opt.body;assert.equal(params.get('Record'),'true');assert.equal(params.get('TimeLimit'),'30');assert.equal(params.get('TimeOut'),'20');
    await assert.rejects(handler('POST','/dial',{to:config.to,consent:true}),{status:409});
    assert.equal(fetched.length,1);
    // Even after process restart, the persistent ledger prevents another call.
    await assert.rejects(createBroker({config,state,fetcher}).handler('POST','/dial',{to:config.to,consent:true}),{status:409});
  }finally{fs.rmSync(state,{recursive:true,force:true});}
});
test('provider-confirmed status and exact returned recording bytes',async()=>{
  const state=temp(), audio=Buffer.concat([Buffer.from('ID3'),Buffer.alloc(20,0)]);let count=0;
  try{
    const {handler}=createBroker({config,state,fetcher:async(url,opts)=>{
      if(url.endsWith('/connect'))return mockJSON({Sid:sid,Status:'in-progress'});
      if(url.endsWith('.json?details=true'))return mockJSON({Sid:sid,Status:'completed',Details:{ConversationDuration:12,Leg2Status:'completed'},Price:'1.5',RecordingUrl:'https://s3-ap-southeast-1.amazonaws.com/test/audio.mp3'});
      assert.equal(opts.headers,undefined);count++;return new Response(audio);
    }});
    await handler('POST','/dial',{to:config.to,consent:true});
    await assert.rejects(handler('POST','/status',{sid:'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'}),{status:403});
    const status=await handler('POST','/status',{sid});assert.equal(status.talkDuration,12);assert.equal(status.price,1.5);assert.equal(status.recordingAvailable,true);
    const r=await handler('POST','/recording',{sid});assert.equal(r.size,audio.length);assert.deepEqual(Buffer.from(r.base64,'base64'),audio);assert.equal(count,1);
  }finally{fs.rmSync(state,{recursive:true,force:true});}
});
test('untrusted provider recording link refused; no fabricated talk time',async()=>{
  const state=temp();let calls=0;
  try{
    const {handler}=createBroker({config,state,fetcher:async(url)=>{calls++;return mockJSON(url.endsWith('/connect')?{Sid:sid,Status:'in-progress'}:{Sid:sid,Status:'completed',RecordingUrl:'https://untrusted.example/audio.mp3'});}});
    await handler('POST','/dial',{to:config.to,consent:true});
    const s=await handler('POST','/status',{sid});assert.equal(s.talkDuration,null);assert.equal(s.recordingAvailable,false);
    await assert.rejects(handler('POST','/recording',{sid}),{status:409});assert.equal(calls,3);
  }finally{fs.rmSync(state,{recursive:true,force:true});}
});
test('API error consumes reservation; no repeat dialing',async()=>{
  const state=temp();let calls=0;
  try{
    const {handler}=createBroker({config,state,fetcher:async()=>{calls++;return new Response('',{status:403});}});
    await assert.rejects(handler('POST','/dial',{to:config.to,consent:true}),{status:502});
    await assert.rejects(handler('POST','/dial',{to:config.to,consent:true}),{status:409});assert.equal(calls,1);
  }finally{fs.rmSync(state,{recursive:true,force:true});}
});
