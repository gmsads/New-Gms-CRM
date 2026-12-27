'use strict';
const http=require('node:http'),path=require('node:path'),fs=require('node:fs');
const allowed=()=>process.env.GMS_PREVIEW_MODE==='codespaces'&&process.env.GMS_PREVIEW_NETNS==='1'&&process.env.GMS_STAGING==='1'&&typeof process.env.GMS_PREVIEW_STATE==='string'&&process.env.GMS_PREVIEW_STATE.endsWith('/.local/share/gms-crm-preview');
const state=()=>process.env.GMS_PREVIEW_STATE;
const fault=(statusCode,message)=>Object.assign(new Error(message),{statusCode});
const request=(operation,payload)=>new Promise((resolve,reject)=>{
  if(!allowed())return reject(fault(404,'Staging Exotel is disabled'));
  const socketPath=path.join(state(),'exotel.sock');
  if(!fs.existsSync(socketPath))return reject(fault(503,'Exotel trial broker has not been enabled'));
  const body=JSON.stringify(payload);
  const req=http.request({socketPath,path:'/'+operation,method:'POST',headers:{'content-type':'application/json','content-length':Buffer.byteLength(body)},timeout:45000},res=>{
    const chunks=[];let n=0;
    res.on('data',d=>{n+=d.length;if(n>12*1024*1024)req.destroy(new Error('Size limit'));else chunks.push(d);});
    res.on('end',()=>{try{const value=JSON.parse(Buffer.concat(chunks));if(res.statusCode!==200)throw fault(res.statusCode,value.message||'Exotel unavailable');resolve(value);}catch(e){reject(e);}});
  });
  req.on('timeout',()=>req.destroy(fault(504,'Provider timed out; never retry dial automatically')));
  req.on('error',reject);req.end(body);
});
module.exports={allowed,state,request};
