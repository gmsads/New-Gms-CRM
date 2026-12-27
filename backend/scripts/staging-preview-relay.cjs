'use strict';
const net=require('node:net'), path=require('node:path');
const socket=path.join(process.env.GMS_PREVIEW_STATE,'preview.sock');
net.createServer(client=>{
  const upstream=net.connect(socket);
  client.on('error',()=>upstream.destroy());
  upstream.on('error',()=>client.destroy());
  client.pipe(upstream).pipe(client);
}).listen(5050,'127.0.0.1');
