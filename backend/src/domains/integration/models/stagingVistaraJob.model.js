'use strict';
const mongoose=require('mongoose');
const schema=new mongoose.Schema({
  _id:String, // One durable reservation per explicitly approved test run, no redial on restart.
  intakeId:{type:mongoose.Schema.Types.ObjectId,required:true,unique:true},
  leadId:{type:mongoose.Schema.Types.ObjectId,required:true},
  callRecordId:{type:mongoose.Schema.Types.ObjectId,required:true},
  followupRecordId:{type:mongoose.Schema.Types.ObjectId,required:true},
  ownerId:{type:mongoose.Schema.Types.ObjectId,required:true},
  phone:{type:String,required:true}, agentId:{type:String,required:true},
  maxSeconds:{type:Number,enum:[120,180],required:true},
  status:{type:String,enum:['queued','dispatching','submitted','review','complete'],default:'queued'},
  providerCallId:String, startedAt:Date, nextPollAt:Date,
  note:String, expiresAt:Date, optOut:Boolean
},{timestamps:true});
module.exports=mongoose.models.StagingVistaraJob||mongoose.model('StagingVistaraJob',schema);
