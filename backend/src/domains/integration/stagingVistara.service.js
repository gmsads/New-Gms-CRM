'use strict';
const mongoose=require('mongoose');
const Job=require('./models/stagingVistaraJob.model');
const Lead=require('../telecrm/models/lead.model');
const Intake=require('./models/leadIntake.model');
const LeadCall=require('../telecrm/models/leadCall.model');
const Followup=require('../telecrm/models/leadFollowup.model');
const User=require('../users/user.model');
const C=require('./stagingVistara.contract');
const ROOT='https://app.vistaraai.in/api/v1/calls';
const getConfig=()=> C.config(process.env,mongoose.connection.name);
const testOwner=async cfg=> User.findOne({_id:cfg.ownerId,email:/@test\.local$/i,status:{$in:['ACTIVE','PROBATION']}}).select('_id').lean();
async function enqueue(row,result) {
  const cfg=getConfig();
  if(!cfg || row.provider!=='WEBSITE' || result.status!=='added' || !result.lead) return;
  const lead=await Lead.findById(result.lead).lean();
  const body=C.request({...row.toObject(),status:result.status},lead,cfg);
  if(!body || !await testOwner(cfg)) return;
  // No historical leads, no unconsented numbers, no automatic repeat calls.
  if (await Job.exists({phone:body.phone,optOut:true})) return;
  await Job.init();
  try {
    await Job.create({_id:cfg.runId,intakeId:row._id,leadId:lead._id,ownerId:cfg.ownerId,
      callRecordId:new mongoose.Types.ObjectId(),followupRecordId:new mongoose.Types.ObjectId(),
      phone:body.phone,agentId:cfg.agentId,maxSeconds:cfg.maxSeconds,expiresAt:new Date(cfg.expires)});
  } catch(e) { if(e.code!==11000) throw e; }
}
async function api(cfg,path,opts={}) {
  const response=await fetch(ROOT+path,{...opts,redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{'x-api-key':cfg.apiKey,'Content-Type':'application/json',...(opts.method==='POST'?{'x-call-type':'test','x-calling-number-type':'general'}:{})}});
  if(!response.ok) throw new Error('Provider request unsuccessful');
  return response.json();
}
async function tick() {
  const cfg=getConfig(); if(!cfg) return;
  if(!await testOwner(cfg)) return;
  // POST is claimed before the external side effect. Unknown response/crash is
  // never retried; inspect provider history manually before another approved run.
  const claimed=await Job.findOneAndUpdate({_id:cfg.runId,status:'queued',phone:cfg.approved,
    ownerId:cfg.ownerId,agentId:cfg.agentId,maxSeconds:cfg.maxSeconds,expiresAt:{$gt:new Date()}},
    {$set:{status:'dispatching',startedAt:new Date()}},{returnDocument:'after'});
  if(claimed) {
    const row=await Intake.findById(claimed.intakeId).lean(),lead=await Lead.findById(claimed.leadId).lean();
    const body=row&&C.request(row,lead,cfg);
    if(!body || body.phone!==claimed.phone || await Job.exists({phone:claimed.phone,optOut:true})) {
      await Job.updateOne({_id:claimed._id},{$set:{status:'review',note:'Eligibility changed; no call sent.'}}); return;
    }
    try {
      const reply=await api(cfg,'/initiate',{method:'POST',body:JSON.stringify(body)});
      if(reply?.success!==true || !C.UUID.test(reply.callId||'')) throw new Error('Unconfirmed initiation');
      await Job.updateOne({_id:claimed._id},{$set:{status:'submitted',providerCallId:reply.callId,nextPollAt:new Date(Date.now()+15000)}});
    } catch (_) {
      await Job.updateOne({_id:claimed._id},{$set:{status:'review',note:'Unconfirmed provider response; never automatically resend.'}});
    }
    return;
  }
  const job=await Job.findOneAndUpdate({_id:cfg.runId,status:'submitted',phone:cfg.approved,
    ownerId:cfg.ownerId,agentId:cfg.agentId,maxSeconds:cfg.maxSeconds,nextPollAt:{$lte:new Date()}},
    {$set:{nextPollAt:new Date(Date.now()+30000)}},{returnDocument:'after'});
  if(!job) return;
  if(!C.UUID.test(job.providerCallId||'')) return;
  if(Date.now()-job.startedAt.getTime()>30*60e3) {
    await Job.updateOne({_id:job._id},{$set:{status:'review',note:'Result not confirmed within 30 minutes; inspect provider.'}}); return;
  }
  let r;
  try { r=C.result(await api(cfg,'/'+job.providerCallId),job); } catch { return; }
  if(!r) return;
  const lead=await Lead.findById(job.leadId).lean();
  if(!lead || lead.isDeleted) {
    await Job.updateOne({_id:job._id},{$set:{status:'review',note:'Original staging lead unavailable; result not attached.'}}); return;
  }
  // Stable document ids make a result retry idempotent and do not overwrite
  // pre-existing human activity or recordings.
  await LeadCall.updateOne({_id:job.callRecordId},{$setOnInsert:{
    leadId:job.leadId,callerId:job.ownerId,callerName:'Vistara AI (staging)',calleePhone:job.phone,
    companyName:lead.companyName,provider:'Vistara AI',providerCallId:job.providerCallId,
    callStatus:r.status,callLifecycleStage:r.status==='Connected'?'Completed':r.status==='Busy'?'Busy':r.status==='No Answer'?'No Answer':'Failed',
    durationSeconds:r.duration,providerConfirmed:true,direction:'Outbound',startTime:job.startedAt,endTime:r.endTime,
    recordingUrl:r.recordingUrl,recordingConsent:r.consent,aiTranscript:r.transcript,aiSummary:r.summary,
    leadSource:'Website',remarks:r.summary||('Vistara result: '+r.outcome),businessDisposition:r.outcome,
    storageProvider:'VISTARA',uploadStatus:r.recordingUrl?'SUCCESS':'PENDING'
  }},{upsert:true,runValidators:true});
  if(r.optOut) await Job.updateOne({_id:job._id},{$set:{optOut:true}});
  if(r.callbackAt) await Followup.updateOne({_id:job.followupRecordId},{$setOnInsert:{
    leadId:job.leadId,userId:job.ownerId,userName:'Staging test owner',...C.localParts(r.callbackAt),
    scheduledAt:r.callbackAt,remarks:'Customer-confirmed callback from Vistara AI',type:'Call',status:'Pending'
  }},{upsert:true,runValidators:true});
  await Job.updateOne({_id:job._id},{$set:{status:r.needsReview?'review':'complete',optOut:r.optOut,
    note:r.needsReview?'Duration or exact follow-up time needs review.':'Provider result attached to staging lead.'}});
}
let timer;
function start() {
  if(timer || !getConfig()) return;
  let busy=false;
  timer=setInterval(async()=>{
    if(busy) return;
    busy=true;
    try {await tick();} catch {console.error('[Staging Vistara] Worker error; no automatic redial.');}
    finally {busy=false;}
  },15000);
  timer.unref?.();
}
module.exports={enqueue,tick,start};
