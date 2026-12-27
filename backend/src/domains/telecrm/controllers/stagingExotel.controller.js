'use strict';
// A single consented Exotel trial call can be initiated only by the dummy preview admin.
const mongoose=require('mongoose'), fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const Lead=require('../models/lead.model'), LeadCall=require('../models/leadCall.model');
const bridge=require('../services/stagingExotel.service');
const lifecycle=require('../services/callLifecycle.service');
const guard=(req,res,next)=>{
  if(!bridge.allowed())return res.sendStatus(404);
  if(req.user?.role!=='ADMIN'||req.user.email!=='admin@test.local')return res.sendStatus(403);
  next();
};
const fail=(res,e)=>res.status(e.statusCode||502).json({success:false,message:e.statusCode?e.message:'Staging Exotel operation failed safely'});
const find=async req=>mongoose.isValidObjectId(req.params.id)?LeadCall.findOne({_id:req.params.id,callerId:req.user._id,provider:'Exotel'}):null;
async function register(req,res,operation){
  try{
    if(req.body.consent!==true)return res.status(400).json({success:false,message:'Both test participants must consent to recording'});
    if(!mongoose.isValidObjectId(req.body.leadId))return res.sendStatus(400);
    const lead=await Lead.findById(req.body.leadId);
    if(!lead||lead.isDeleted||!String(lead.contactPerson).startsWith('QA-EXOTEL-'))return res.status(400).json({success:false,message:'Only an explicitly labeled synthetic Exotel test lead can be called'});
    const result=await bridge.request(operation,{to:lead.phone,consent:true});
    const existing=await LeadCall.findOne({provider:'Exotel',providerCallId:result.sid});
    if(existing){
      if(String(existing.leadId)!==String(lead._id)||String(existing.callerId)!==String(req.user._id))return res.sendStatus(409);
      return res.json({success:true,data:{callId:existing._id,providerCallId:result.sid,status:result.status}});
    }
    const startedAt=result.startedAt?new Date(result.startedAt):new Date();
    const call=await LeadCall.create({leadId:lead._id,callerId:req.user._id,callerName:req.user.name,calleePhone:lead.phone,
      provider:'Exotel',providerCallId:result.sid,providerConfirmed:false,callLifecycleStage:'Initiated',
      callStatus:'Connected',durationSeconds:0,talkDuration:0,uploadStatus:'PENDING',callStartTime:startedAt,startTime:startedAt});
    await lifecycle.transitionStage({callId:call._id,newStage:'Initiated',timestamp:startedAt,performedBy:req.user._id,performedByName:req.user.name});
    return res.json({success:true,data:{callId:call._id,providerCallId:result.sid,status:result.status}});
  }catch(e){return fail(res,e);}
}
const dial=(req,res)=>register(req,res,'dial');
const recover=(req,res)=>register(req,res,'recover');
async function sync(req,res){
  try{
    const call=await find(req);if(!call)return res.sendStatus(404);
    const s=await bridge.request('status',{sid:call.providerCallId});
    if(s.sid!==call.providerCallId)return res.sendStatus(502);
    // A completed bridge may have delayed call details; never invent talk time or no-answer.
    if(s.terminal && (s.status!=='completed'||s.talkDuration!==null||s.connected)){
      let stage=s.status==='completed'?'Completed':s.status==='busy'?'Busy':s.status==='no-answer'?'No Answer':s.status.includes('cancel')?'Cancelled':'Failed';
      if(s.status==='completed'&&!s.connected)stage='No Answer';
      const dur=Number.isFinite(s.talkDuration)?s.talkDuration:0;
      call.providerConfirmed=true;call.callStatus=stage==='Completed'?'Connected':stage==='Cancelled'?'Failed':stage;
      call.durationSeconds=dur;call.talkDuration=dur;if(Number.isFinite(s.price))call.callCost=s.price;
      if(s.startedAt){call.startTime=new Date(s.startedAt);call.callStartTime=call.startTime;}
      if(!call.endTime){call.endTime=s.endedAt?new Date(s.endedAt):new Date();call.callEndTime=call.endTime;}
      // Persist verified telephony facts even if the recording is momentarily unavailable.
      await call.save();
      if(s.recordingAvailable&&!call.recordingUrl){
        const result=await bridge.request('recording',{sid:call.providerCallId}), audio=Buffer.from(result.base64,'base64');
        const digest=crypto.createHash('sha256').update(audio).digest('hex');
        if(audio.length!==result.size||digest!==result.sha256)throw Object.assign(new Error('Recording checksum mismatch'),{statusCode:502});
        const dir=path.join(bridge.state(),'exotel-audio');fs.mkdirSync(dir,{recursive:true,mode:0o700});
        fs.writeFileSync(path.join(dir,String(call._id)+'.mp3'),audio,{mode:0o600});
        call.recordingUrl='/api/telecrm/staging-exotel/calls/'+call._id+'/recording';
        call.recordingSize=audio.length;call.checksum=digest;call.recordingFormat='mp3';call.storageProvider='LOCAL';call.uploadStatus='SUCCESS';
      }
      await call.save();
      if(!['Disposed',stage].includes(call.callLifecycleStage)){
        await lifecycle.transitionStage({callId:call._id,newStage:stage,timestamp:call.callEndTime||new Date(),performedBy:req.user._id,performedByName:req.user.name,
          metadata:{durationSeconds:dur,talkDuration:dur,recordingUrl:call.recordingUrl}});
      }
    }
    const fresh=await LeadCall.findById(call._id).lean();
    return res.json({success:true,data:{...s,callId:call._id,recordingSize:fresh.recordingSize,uploadStatus:fresh.uploadStatus,providerConfirmed:fresh.providerConfirmed}});
  }catch(e){return fail(res,e);}
}
async function audio(req,res,download=false){
  try{
    const call=await find(req);if(!call||!call.recordingUrl)return res.sendStatus(404);
    const file=path.join(bridge.state(),'exotel-audio',String(call._id)+'.mp3');
    if(!fs.existsSync(file))return res.sendStatus(404);
    res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
    res.type('audio/mpeg');if(download===true||req.query.download==='1')res.attachment('call_'+call._id+'.mp3');
    // This is a server-generated ObjectId filename beneath the authenticated staging-only
    // directory, not request-supplied filesystem input. Allow its private .local parent.
    return res.sendFile(path.basename(file),{root:path.dirname(file),dotfiles:'allow',cacheControl:false,acceptRanges:true});
  }catch(e){return fail(res,e);}
}
module.exports={guard,dial,recover,sync,audio};
