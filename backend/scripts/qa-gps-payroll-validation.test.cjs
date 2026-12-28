'use strict';
// Offline regression tests. All HR/attendance controllers use stub collections.
// The real Mongoose schema is validated without opening a DB connection.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
function isolated(relative, dependencies) {
  const src = fs.readFileSync(path.join(root, relative), 'utf8');
  const module = {exports:{}};
  vm.runInNewContext(src, {module, exports:module.exports, require(name) {
    if (!(name in dependencies)) throw Error('Unexpected dependency: '+name);
    return dependencies[name];
  }, process:{env:{APP_TIMEZONE:'Asia/Kolkata'}}, Date, Intl, Number, Math, Error, Object, Array, String, Boolean});
  return module.exports;
}
const office = { _id:'employee', role:'HR', department:'HR', homeBranch:{_id:'branch',name:'QA Test Branch',location:{lat:17,lng:78},radiusMeters:200,startTime:'09:30',graceMinutes:15,isActive:true} };
const field = {...office,role:'FIELD_EXEC'};
function attendance(user){
  let created=0;
  const api=isolated('src/services/selfAttendance.service.js',{
    '../domains/hr/attendance.model':{ findOne:async()=>null,create:async x=>{created++;return {...x,_id:'new'};} },
    '../domains/hr/branch.model':{},
    '../domains/users/user.model':{findById:()=>({select:()=>({populate:()=>({lean:async()=>user})})})}
  });
  return {api,created:()=>created};
}
for(const [name,body,code] of [
 ['null latitude',{lat:null,lng:78},'NO_LOCATION'],
 ['empty longitude',{lat:17,lng:''},'NO_LOCATION'],
 ['boolean coordinate',{lat:true,lng:78},'NO_LOCATION'],
 ['array coordinate',{lat:[17],lng:78},'NO_LOCATION'],
 ['out of range latitude',{lat:91,lng:78},'NO_LOCATION'],
 ['origin coordinate',{lat:0,lng:0},'NO_LOCATION'],
 ['negative accuracy',{lat:17,lng:78,accuracy:-1},'INVALID_ACCURACY'],
 ['blank accuracy',{lat:17,lng:78,accuracy:''},'INVALID_ACCURACY'],
 ['nonfinite accuracy',{lat:17,lng:78,accuracy:'Infinity'},'INVALID_ACCURACY'],
 ['outside geofence',{lat:17.02,lng:78,accuracy:10},'OUTSIDE_FENCE'],
 ['rough office fix',{lat:17,lng:78,accuracy:501},'ROUGH_LOCATION']
]){
 test('GPS '+name,async()=>{const {api,created}=attendance(office);await assert.rejects(()=>api.checkIn('employee',body),e=>e.code===code);assert.equal(created(),0);});
}
test('GPS accepts valid office geofence fix',async()=>{const {api,created}=attendance(office);const r=await api.checkIn('employee',{lat:17,lng:78,accuracy:15});assert.equal(r.mode,'OFFICE');assert.equal(r.record.checkIn.distanceM,0);assert.equal(created(),1);});
test('GPS field employee may check in outside office fence',async()=>{const {api,created}=attendance(field);const r=await api.checkIn('employee',{lat:17.02,lng:78,accuracy:10});assert.equal(r.mode,'FIELD');assert.equal(created(),1);});
test('GPS office employee needs assigned branch',async()=>{const {api}=attendance({...office,homeBranch:null});await assert.rejects(()=>api.checkIn('employee',{lat:17,lng:78,accuracy:15}),e=>e.code==='NO_BRANCH');});
test('GPS exempt management user blocked',async()=>{const {api}=attendance({...office,role:'CEO'});await assert.rejects(()=>api.checkIn('employee',{lat:17,lng:78}),e=>e.code==='EXEMPT');});
test('GPS antipodal distance stays finite',()=>{const {api}=attendance(office);assert.ok(Number.isFinite(api.distanceM({lat:17,lng:78},{lat:-17,lng:-102})));});
function response(){return {statusCode:200,status(n){this.statusCode=n;return this;},json(body){this.body=body;return this;}};}
function branchController(){
 let writes=0;
 const controller=isolated('src/api/controllers/branch.controller.js',{
  mongoose:{isValidObjectId:()=>true},
  '../../domains/hr/branch.model':{create:async x=>{writes++;return x;},findById:async()=>({save:async()=>{writes++;}})},
  '../../domains/users/user.model':{},'../../guards/audit.helper':{createAuditLog:async()=>{}}
 });
 return {controller,writes:()=>writes};
}
for(const [name,loc] of [['null latitude',{lat:null,lng:78}],['blank longitude',{lat:17,lng:''}],['boolean',{lat:true,lng:78}],['out of bounds',{lat:91,lng:78}],['origin',{lat:0,lng:0}]]) {
 test('Branch rejects '+name,async()=>{const {controller,writes}=branchController();for(const fn of ['create','update']){const res=response();await controller[fn]({body:{name:'QA Branch',location:loc},params:{id:'qa'},user:{_id:'admin'}},res);assert.equal(res.statusCode,400);assert.equal(writes(),0);}});
}
test('Branch accepts a valid numeric coordinate pair',async()=>{const {controller,writes}=branchController();const res=response();await controller.create({body:{name:'QA Branch',location:{lat:'17',lng:78}},user:{_id:'admin'}},res);assert.equal(res.statusCode,201);assert.equal(res.body.data.location.lat,17);assert.equal(writes(),1);});
test('Payslip controller applies update validators and strips system fields',async()=>{
 let value,options,created;
 class Payslip{constructor(data){created=data;Object.assign(this,data);}async save(){} static async findByIdAndUpdate(id,body,opts){value=body;options=opts;return {...body};}}
 const c=isolated('src/api/controllers/hrCompensation.controller.js',{'../../utils/safeBody':require(path.join(root,'src/utils/safeBody.js')),'../../domains/hr/compensation.model':{},'../../domains/hr/payslip.model':Payslip});
 const req={body:{month:12,grossEarnings:1000,generatedBy:'fake',_id:'fake',unknown:'x',$inc:{netPay:100}},params:{id:'qa'},user:{_id:'admin'}};
 await c.updatePayslip(req,response());assert.equal(options.runValidators,true);assert.equal(value.month,12);assert.equal(value.generatedBy,undefined);assert.equal(value._id,undefined);assert.equal(value.unknown,undefined);assert.equal(value.$inc,undefined);
 await c.createPayslip(req,response());assert.equal(created.generatedBy,'admin');assert.equal(created._id,undefined);assert.equal(created.unknown,undefined);
});
test('Real Mongoose payslip schema rejects invalid periods and numbers',()=>{
 const M=require(path.join(root,'src/domains/hr/payslip.model.js'));
 const base={employee:'507f1f77bcf86cd799439011',month:12,year:2026,basicSalary:1000,grossEarnings:1100,netPay:1000};
 for(const [field,value] of [['month',0],['month',13],['month',1.5],['year',2026.5],['year',99],['basicSalary',-1],['allowances',-1],['deductions',-1],['grossEarnings',Infinity],['netPay',Infinity],['netPay',NaN]]){
  const error=new M({...base,[field]:value}).validateSync();assert.ok(error?.errors?.[field],field+' should reject '+value);
 }
 assert.equal(new M(base).validateSync(),undefined);
});
