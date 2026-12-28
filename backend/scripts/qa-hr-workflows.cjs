'use strict';
// End-to-end API QA with disposable, synthetic-only preview (same network namespace).
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
assert.equal(process.env.GMS_PREVIEW_NETNS,'1');
assert.equal(process.env.GMS_PREVIEW_MODE,'ci');
assert.ok(!Object.entries(os.networkInterfaces()).some(([n,a])=>n!=='lo'&&a?.length));
const state=process.env.GMS_PREVIEW_STATE;
assert.ok(state && path.isAbsolute(state));
const {password,accounts}=JSON.parse(fs.readFileSync(path.join(state,'credentials.json'),'utf8'));
const base='http://127.0.0.1:5050';
let passed=0,failed=0;
const results=[];
async function api(method,route,user,body){
 const r=await fetch(base+'/api'+route,{method,headers:{'content-type':'application/json',...(user?{authorization:'Bearer '+user.token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});
 assert.equal(r.headers.get('x-gms-environment'),'staging-preview');
 const json=await r.json();
 return {status:r.status,json};
}
function status(r,n){assert.equal(r.status,n,typeof r.json.message==='string'?r.json.message.slice(0,140):'unexpected response');return r.json;}
async function check(name,fn){try{await fn();passed++;results.push({name,status:'PASS'});console.log('HR_QA PASS '+name);}catch(e){failed++;results.push({name,status:'FAIL',message:String(e.message).slice(0,200)});console.log('HR_QA FAIL '+name+': '+String(e.message).slice(0,200));}}
async function main(){
 const health=await fetch(base+'/health');assert.equal(health.headers.get('x-gms-environment'),'staging-preview');
 const users={};
 for(const a of accounts){
  await check(a.role+' login and profile',async()=>{
   const u=status(await api('POST','/auth/login',null,{login:a.login,password}),200);assert.ok(u.token&&u._id);assert.equal(u.role,a.role);
   const me=status(await api('GET','/auth/me',u),200);assert.equal(me._id,u._id);
   users[a.login.split('@')[0]]=u;
  });
 }
 for(const a of accounts){
  await check(a.role+' payroll access guard',async()=>{const u=users[a.login.split('@')[0]];assert.ok(u);const allowed=['ADMIN','CEO','HR','MD','MD_CEO'].includes(a.role);status(await api('GET','/hr-compensation/payslips',u),allowed?200:403);});
 }
 const {admin,hr,design,field,exec}=users;
 const point={lat:17,lng:78,accuracy:10};
 let branch,slip,comp;
 await check('Branch creation by HR',async()=>{branch=status(await api('POST','/branches',hr,{name:'QA synthetic branch',code:'QA',location:{lat:17,lng:78},radiusMeters:200}),201).data;assert.ok(branch._id);});
 await check('Branch creation blocked for sales executive',async()=>status(await api('POST','/branches',exec,{name:'QA forbidden',location:{lat:17,lng:78}}),403));
 await check('Invalid branch coordinates rejected by real API',async()=>status(await api('POST','/branches',hr,{name:'QA invalid',location:{lat:null,lng:78}}),400));
 await check('Office branch assignment by HR',async()=>status(await api('PATCH','/branches/assign',hr,{userIds:[design._id],branchId:branch._id}),200));
 await check('Office outside-geofence check-in rejected',async()=>{const r=await api('POST','/attendance/me/check-in',design,{lat:17.02,lng:78,accuracy:10});status(r,403);assert.equal(r.json.code,'OUTSIDE_FENCE');});
 await check('Invalid device coordinate rejected',async()=>{const r=await api('POST','/attendance/me/check-in',design,{lat:null,lng:78});status(r,400);assert.equal(r.json.code,'NO_LOCATION');});
 await check('Office check-in within simulated geofence',async()=>{const r=status(await api('POST','/attendance/me/check-in',design,point),200);assert.equal(r.data.mode,'OFFICE');assert.equal(r.data.record.checkIn.distanceM,0);assert.equal(r.data.record.status,'PRESENT');});
 await check('Duplicate check-in is idempotent',async()=>{const r=status(await api('POST','/attendance/me/check-in',design,point),200);assert.equal(r.data.already,true);});
 await check('Office check-out and recorded work hours',async()=>{const r=status(await api('POST','/attendance/me/check-out',design,point),200);assert.ok(r.data.record.checkOut.at);assert.ok(r.data.record.workHours>=0);});
 await check('Field check-in outside office',async()=>{const r=status(await api('POST','/attendance/me/check-in',field,{lat:17.03,lng:78,accuracy:10}),200);assert.equal(r.data.mode,'FIELD');assert.ok(r.data.record.checkIn.at);});
 await check('HR attendance board reflects check-ins',async()=>{const r=status(await api('GET','/attendance/board',hr),200);assert.ok(r.data.rows.some(x=>x._id===design._id&&x.checkIn?.at&&x.checkOut?.at));assert.ok(r.data.rows.some(x=>x._id===field._id&&x.checkIn?.at));});
 await check('Non-manager attendance board blocked',async()=>status(await api('GET','/attendance/board',design),403));
 const wages={employee:design._id,month:12,year:2026,basicSalary:1000,allowances:100,grossEarnings:1100,deductions:50,netPay:1050,status:'DRAFT'};
 await check('Payscale invalid month blocked',async()=>status(await api('POST','/hr-compensation/payslips',hr,{...wages,month:13}),400));
 await check('Synthetic draft payslip created',async()=>{slip=status(await api('POST','/hr-compensation/payslips',hr,{...wages,generatedBy:exec._id}),201);assert.equal(slip.generatedBy,hr._id);assert.equal(slip.netPay,1050);assert.equal(slip.status,'DRAFT');});
 await check('Payslip invalid update blocked',async()=>status(await api('PUT','/hr-compensation/payslips/'+slip._id,hr,{month:0}),400));
 await check('Stored payslip visible and valid after rejected update',async()=>{const rows=status(await api('GET','/hr-compensation/payslips',admin),200);const r=rows.find(x=>x._id===slip._id);assert.equal(r.month,12);assert.equal(r.netPay,1050);});
 await check('Synthetic draft payslip update preserves owner',async()=>{const r=status(await api('PUT','/hr-compensation/payslips/'+slip._id,hr,{allowances:150,grossEarnings:1150,netPay:1100,generatedBy:exec._id}),200);assert.equal(r.netPay,1100);assert.equal(r.generatedBy,hr._id);});
 await check('Negative compensation rejected',async()=>status(await api('POST','/hr-compensation/compensations',hr,{employee:design._id,type:'INCENTIVE',amount:-10}),400));
 await check('Synthetic incentive submitted',async()=>{comp=status(await api('POST','/hr-compensation/compensations',hr,{employee:design._id,type:'INCENTIVE',amount:123.45,status:'COMPLETED',reason:'QA only'}),201);assert.equal(comp.status,'SUBMITTED');});
 await check('HR cannot perform manager sign-off',async()=>status(await api('PATCH','/hr-compensation/compensations/'+comp._id+'/review',hr,{action:'approve'}),403));
 await check('Admin manager sign-off succeeds',async()=>{const r=status(await api('PATCH','/hr-compensation/compensations/'+comp._id+'/review',admin,{action:'approve'}),200);assert.equal(r.status,'MANAGER_APPROVED');});
 await check('Reviewed incentive amount locked',async()=>status(await api('PUT','/hr-compensation/compensations/'+comp._id,hr,{amount:999}),409));
 await check('HR approval succeeds with review log',async()=>{const r=status(await api('PATCH','/hr-compensation/compensations/'+comp._id+'/review',hr,{action:'approve'}),200);assert.equal(r.status,'HR_APPROVED');assert.equal(r.reviewLog.length,2);});
 console.log('HR_QA_SUMMARY '+JSON.stringify({passed,failed,total:passed+failed}));
 fs.writeFileSync(path.join(state,'hr-workflow-results.json'),JSON.stringify({passed,failed,results},null,2),{mode:0o600});
 if(failed)process.exitCode=1;
}
main().catch(e=>{console.error('HR_QA_FATAL',String(e.message).slice(0,200));process.exitCode=1;});
