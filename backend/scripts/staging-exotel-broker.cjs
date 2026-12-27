'use strict';
// Only for the private Codespace preview. No generic proxy, no production credentials, no TCP listener.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const phone = v => {const x=String(v||'').trim().replace(/^00/,'+').replace(/[\s()-]/g,'');return /^\+91[6-9]\d{9}$/.test(x)?x:/^[6-9]\d{9}$/.test(x)?'+91'+x:null;};
const err = (status,message)=>Object.assign(new Error(message),{status});
const terminal=new Set(['completed','failed','busy','no-answer','canceled','cancelled']);
function createBroker({config, state, fetcher=fetch}){
  const cfg=config, from=phone(cfg.from), to=phone(cfg.to);
  assert.ok(from&&to&&from!==to,'Two distinct Indian test phones required');
  assert.ok(['api.exotel.com','api.in.exotel.com'].includes(cfg.host),'Exotel API host only');
  assert.match(cfg.accountSid,/^[A-Za-z0-9_-]{2,100}$/);
  assert.match(String(cfg.callerId),/^(?:\+91|0)?[0-9]{10}$/);
  assert.ok(typeof cfg.key==='string'&&cfg.key.length>5&&typeof cfg.token==='string'&&cfg.token.length>5,'Exotel credentials required');
  assert.equal(cfg.recordingConsent,true,'Both testing participants must consent to recording');
  const base='https://'+cfg.host+'/v1/Accounts/'+encodeURIComponent(cfg.accountSid)+'/Calls';
  const ledger=path.join(state,'exotel-one-call.json');
  const auth='Basic '+Buffer.from(cfg.key+':'+cfg.token).toString('base64');
  const requestJSON=async (route,opts={})=>{
    let r;try{r=await fetcher(base+route,{...opts,headers:{Authorization:auth,...(opts.headers||{})},redirect:'error',signal:AbortSignal.timeout(20000)});}
    catch{throw err(502,'Exotel connection error (dial not retried)');}
    if(!r.ok)throw err(502,'Exotel API HTTP '+r.status+' (request not retried)');
    try{return await r.json();}catch{throw err(502,'Exotel returned a non-JSON response; reconcile before any further action');}
  };
  const request=async(route,opts={})=>{
    const j=await requestJSON(route,opts);
    if(!j.Call)throw err(502,'Exotel call details missing');
    return j.Call;
  };
  const time=v=>{
    if(typeof v!=='string')return NaN;
    // Voice v1 timestamps are IST when supplied without timezone; preserve explicit offsets.
    const x=v.replace(' ','T');
    return Date.parse(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(x)?x:x+'+05:30');
  };
  const providerPhone=v=>phone(String(v||'').replace(/^0(?=[6-9]\d{9}$)/,'').replace(/^91(?=[6-9]\d{9}$)/,'+91'));
  const samePair=c=>providerPhone(c.From)===from&&providerPhone(c.To)===to;
  const matchesTime=(c,reservedAt)=>Math.abs(time(c.StartTime||c.DateCreated)-Date.parse(reservedAt))<=30000;
  const validSid=sid=>/^[a-zA-Z0-9_-]{16,100}$/.test(sid||'');
  const lookup=async sid=>{
    let saved;try{saved=JSON.parse(fs.readFileSync(ledger,'utf8'));}catch{throw err(404,'No authorized test call');}
    if(!/^[a-zA-Z0-9_-]{16,100}$/.test(sid)||saved.sid!==sid)throw err(403,'Only the single trial call may be retrieved');
    const c=await request('/'+encodeURIComponent(sid)+'.json?details=true');
    if(c.Sid!==sid)throw err(502,'Exotel returned a different call ID');
    return c;
  };
  const safeRecording=url=>{
    let u;try{u=new URL(url);}catch{return false;}
    if(u.protocol!=='https:'||u.username||u.password||u.port)return false;
    // Only Exotel-controlled or AWS S3 recording URLs received from authenticated provider details.
    return /^(?:[a-zA-Z0-9.-]+\.)?exotel\.com$/i.test(u.hostname)||/^(?:[a-zA-Z0-9.-]+\.)?s3(?:[.-][a-zA-Z0-9-]+)*\.amazonaws\.com$/i.test(u.hostname);
  };
  async function handler(method,pathname,body){
    if(method==='POST'&&pathname==='/dial'){
      if(phone(body?.to)!==to)throw err(403,'Only the verified, consenting test recipient may be dialed');
      if(body?.consent!==true)throw err(400,'Recording consent must be confirmed');
      // Reserve the only call before contacting the provider. Never automatically retry.
      try{fs.writeFileSync(ledger,JSON.stringify({reservedAt:new Date().toISOString()}),{flag:'wx',mode:0o600});}
      catch(e){if(e.code==='EEXIST')throw err(409,'Single-call test limit reached');throw e;}
      const params=new URLSearchParams({From:from,To:to,CallerId:String(cfg.callerId),Record:'true',TimeLimit:'30',TimeOut:'20',RecordingFormat:'mp3',CustomField:'GMS_STAGING_SINGLE_TEST'});
      const c=await request('/connect.json',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:params});
      if(!/^[a-zA-Z0-9_-]{16,100}$/.test(c.Sid||''))throw err(502,'Provider call ID missing');
      const reservation=JSON.parse(fs.readFileSync(ledger,'utf8'));
      fs.writeFileSync(ledger,JSON.stringify({...reservation,sid:c.Sid}),{mode:0o600});
      return {sid:c.Sid,status:String(c.Status||'queued')};
    }
    if(method==='POST'&&pathname==='/recover'){
      if(phone(body?.to)!==to||body?.consent!==true)throw err(403,'Only the consenting test recipient may be reconciled');
      let l;try{l=JSON.parse(fs.readFileSync(ledger,'utf8'));}catch{throw err(404,'No reserved trial attempt');}
      if(!Number.isFinite(Date.parse(l.reservedAt)))throw err(409,'Invalid call reservation');
      if(validSid(l.sid)){
        const existing=await lookup(l.sid);
        if(!samePair(existing)||!matchesTime(existing,l.reservedAt))throw err(409,'Recorded provider call does not match reservation');
        return {sid:l.sid,status:existing.Status,startedAt:new Date(time(existing.StartTime||existing.DateCreated)).toISOString()};
      }
      // Read-only reconciliation, never send a second POST to the voice provider. Some
      // Exotel responses omit CustomField; require a single exact phone pair and narrow time match,
      // then independently verify the matching call ID and both endpoints in the detail response.
      const j=await requestJSON('.json?PageSize=10');
      const matches=(Array.isArray(j.Calls)?j.Calls:[]).filter(c=>validSid(c.Sid)&&samePair(c)&&matchesTime(c,l.reservedAt));
      if(matches.length!==1)throw err(409,'Unable to uniquely reconcile trial call; no retry allowed');
      const c=await request('/'+encodeURIComponent(matches[0].Sid)+'.json?details=true');
      if(c.Sid!==matches[0].Sid||!samePair(c)||!matchesTime(c,l.reservedAt)||!terminal.has(String(c.Status||'').toLowerCase()))throw err(409,'Provider call not eligible for reconciliation');
      fs.writeFileSync(ledger,JSON.stringify({...l,sid:c.Sid,recoveredAt:new Date().toISOString()}),{mode:0o600});
      return {sid:c.Sid,status:c.Status,startedAt:new Date(time(c.StartTime||c.DateCreated)).toISOString()};
    }
    if(method==='POST'&&pathname==='/status'){
      const c=await lookup(body?.sid);
      const raw=String(c.Status||'').toLowerCase(), final=terminal.has(raw);
      const dur=c.Details?.ConversationDuration==null||c.Details?.ConversationDuration===''?NaN:Number(c.Details.ConversationDuration), price=Number(c.Price);
      return {sid:c.Sid,status:raw,terminal:final,startedAt:Number.isFinite(time(c.StartTime))?new Date(time(c.StartTime)).toISOString():null,endedAt:Number.isFinite(time(c.EndTime))?new Date(time(c.EndTime)).toISOString():null,
        talkDuration:Number.isFinite(dur)&&dur>=0?dur:null,
        price:c.Price!=null&&Number.isFinite(price)&&price>=0?price:null,
        connected:c.Details?.Leg2Status==='completed'||(Number.isFinite(dur)&&dur>0),
        recordingAvailable:final&&safeRecording(c.RecordingUrl)};
    }
    if(method==='POST'&&pathname==='/recording'){
      const c=await lookup(body?.sid);
      if(!terminal.has(String(c.Status||'').toLowerCase())||!safeRecording(c.RecordingUrl))throw err(409,'Recording not ready or unsupported URL');
      let url=c.RecordingUrl,r;
      for(let hops=0;hops<=2;hops++){
        // Exotel's private recording service requires the account API key and token.
        // Authenticate only to the exact provider recording host, never to S3 or other redirect destinations.
        const credentialHost=new URL(url).hostname==='recordings.exotel.com';
        r=await fetcher(url,{...(credentialHost?{headers:{Authorization:auth}}:{}),redirect:'manual',signal:AbortSignal.timeout(20000)}); if(![301,302,303,307,308].includes(r.status))break; const loc=r.headers.get('location'); const next=loc&&new URL(loc,url).toString(); if(hops===2||!safeRecording(next))throw err(502,'Provider recording redirected to untrusted location'); url=next; }
      if(!r.ok)throw err(502,'Provider recording HTTP '+r.status);
      if(!r.body)throw err(502,'Missing audio');
      const chunks=[];let length=0;
      for await(const x of r.body){length+=x.length;if(length>8*1024*1024)throw err(413,'Recording exceeds test limit');chunks.push(Buffer.from(x));}
      const b=Buffer.concat(chunks);
      if(b.length<12||!(b.toString('ascii',0,3)==='ID3'||(b[0]===255&&(b[1]&224)===224)))throw err(502,'Provider returned non-MP3 recording');
      return {base64:b.toString('base64'),size:b.length,sha256:createHash('sha256').update(b).digest('hex')};
    }
    throw err(404,'Unsupported operation');
  }
  return {handler};
}
async function main(){
  const state=process.env.GMS_PREVIEW_STATE;
  assert.ok(process.env.GMS_EXOTEL_TRIAL_BROKER==='1'&&state&&path.isAbsolute(state)&&state.endsWith('/.local/share/gms-crm-preview'),'Preview state required');
  const cfgPath=path.join(state,'exotel-trial.json'), sock=path.join(state,'exotel.sock');
  const st=fs.statSync(cfgPath);assert.equal(st.mode&0o077,0,'Credentials file must be private');
  const {handler}=createBroker({state,config:JSON.parse(fs.readFileSync(cfgPath,'utf8'))});
  process.umask(0o077);
  const server=http.createServer(async(req,res)=>{
    const send=(n,j)=>{res.writeHead(n,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(j));};
    try{const chunks=[];let n=0;for await(const x of req){n+=x.length;if(n>4096)throw err(413,'Request too large');chunks.push(x);}
      return send(200,await handler(req.method,req.url,JSON.parse(Buffer.concat(chunks).toString()||'{}')));
    }catch(e){send(e.status||502,{message:e.status?e.message:'Exotel request failed safely; not retried'});}
  });
  server.listen(sock,()=>{fs.chmodSync(sock,0o600);console.log('GMS_EXOTEL_TRIAL_READY');});
  const stop=()=>server.close(()=>{try{fs.unlinkSync(sock);}catch{};process.exit(0);});
  process.once('SIGTERM',stop);process.once('SIGINT',stop);
}
if(require.main===module)main().catch(()=>{console.error('Exotel staging broker failed closed');process.exitCode=1;});
module.exports={createBroker,phone};
