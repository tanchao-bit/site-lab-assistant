'use strict';
const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path'),{timingSafeEqual}=require('node:crypto');
const {searchStandard}=require('./search.cjs');
const {BUILD}=require('./service-control.cjs');
function createApp(options={}){
 const token=options.token??process.env.NORM_API_TOKEN??'',origins=options.origins??(process.env.NORM_ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean),lookup=options.lookup||searchStandard;
 const directory=options.directory||__dirname,control=options.control||(process.env.NORM_CONTROL_TOKEN?{token:process.env.NORM_CONTROL_TOKEN,instanceId:process.env.NORM_INSTANCE_ID}:null);let concurrent=0;const rates=new Map(),runs=new Map();
 const files=new Set(['规范查新系统.html','assets/app.css','assets/app.js','assets/export.js','assets/xlsx.full.min.js','assets/icon.png','manifest.webmanifest','sw.js']);
 const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json'};
 const loopback=host=>['localhost','127.0.0.1','[::1]'].includes(host);
 function validToken(req){if(!token)return true;const provided=Buffer.from(req.headers.authorization||''),expected=Buffer.from('Bearer '+token);return provided.length===expected.length&&timingSafeEqual(provided,expected);}
 const server=http.createServer(async(req,res)=>{
  const json=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','SAMEORIGIN');
  let u;try{u=new URL(req.url,'http://'+req.headers.host);}catch{return json(400,{error:'请求地址无效'});}
  // Prevent unauthenticated localhost access through a rebinding hostname.
  if(!token&&!loopback(u.hostname))return json(403,{error:'未设置访问口令，服务只接受本机访问'});
  const origin=req.headers.origin,sameOrigins=['http://'+req.headers.host,'https://'+req.headers.host];
  if(origin&&!sameOrigins.includes(origin)&&!origins.includes(origin))return json(403,{error:'此应用来源尚未被服务允许'});
  if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Access-Control-Allow-Headers','Authorization,Content-Type');}
  if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
  if(u.pathname.startsWith('/api/')){
   if(!validToken(req))return json(401,{error:'需要正确的访问口令'});
   if(u.pathname==='/api/license-time'&&req.method==='GET'){try{return json(200,{now:await require('./license-clock.cjs').clock()});}catch{return json(503,{error:'暂时不可用'});}}
   if(u.pathname==='/api/health'&&req.method==='GET')return json(200,{service:'norm-search-v2',version:3,build:BUILD,storesLedger:false,...(control?{instanceId:control.instanceId}:{})});
   if(u.pathname==='/api/control/stop'&&req.method==='POST'){
    const supplied=Buffer.from(String(req.headers['x-norm-control']||'')),expected=Buffer.from(control?.token||'');
    if(!control||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress)||supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return json(403,{error:'仅本文件夹的关闭工具可关闭后台'});
    if(concurrent)return json(409,{error:'仍在联网查询，请先在页面停止查询，再关闭后台。'});
    json(200,{stopped:true});setImmediate(()=>{server.close();server.closeIdleConnections?.();});return;
   }
   if(u.pathname!=='/api/search'||req.method!=='POST')return json(404,{error:'接口不存在'});
   if(!(req.headers['content-type']||'').startsWith('application/json'))return json(415,{error:'需要JSON请求'});
   const address=req.socket.remoteAddress||'',now=Date.now();for(const [key,v] of rates)if(now-v.at>60000)rates.delete(key);
   const rate=rates.get(address)||{at:now,n:0};rate.n++;rates.set(address,rate);
   if(rate.n>120||concurrent>=3)return json(429,{error:'查询过于频繁或服务繁忙，请稍后再试'});
   let body='';try{for await(const b of req){body+=b.toString('utf8');if(Buffer.byteLength(body)>4096)return json(413,{error:'请求内容过大'});}}catch{return;}
   let data;try{data=JSON.parse(body);}catch{return json(400,{error:'JSON格式错误'});}
   if(typeof data.code!=='string'||data.code.length>120||/[\u0000-\u001f]/.test(data.code)||data.name!=null&&(typeof data.name!=='string'||data.name.length>400)||data.code.trim().length<3&&String(data.name||'').trim().length<2)return json(400,{error:'请提供有效的标准编号或名称'});
   concurrent++;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),75000);res.on('close',()=>controller.abort());
   const stream=data.stream===true;
   if(stream){res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no'});res.flushHeaders();}
   const send=event=>{if(!res.destroyed)res.write(JSON.stringify(event)+'\n');};
   const runId=typeof data.runId==='string'&&/^[\w-]{1,80}$/.test(data.runId)?data.runId:'';
   const batch=runs.get(runId)||{restricted:false};
   if(data.skipCsres===true)batch.restricted=true;
   if(runId&&!runs.has(runId)){
    runs.set(runId,batch);
    if(runs.size>256)runs.delete(runs.keys().next().value);
   }
   const progress=event=>{
    if(stream)send({type:'progress',...event});
   };
   try{const result=await lookup(data.code.trim(),data.name||'',controller.signal,options.fetchPage,progress,batch);if(!res.destroyed){if(stream){send({type:'result',result});res.end();}else json(200,result);}}catch(e){if(!res.destroyed){if(stream){send({type:'error',message:'查询服务暂不可用'});res.end();}else json(502,{error:'查询服务暂不可用'});}}finally{clearTimeout(timer);concurrent--;}
   return;
  }
  if(!['GET','HEAD'].includes(req.method))return json(405,{error:'请求方法不支持'});
  let name;try{name=decodeURIComponent(u.pathname).replace(/^\//,'');}catch{return json(400,{error:'路径编码错误'});}
  if(!name||name==='index.html')name='规范查新系统.html';if(!files.has(name))return json(404,{error:'文件不存在'});
  try{const bytes=await fs.readFile(path.join(directory,name));res.writeHead(200,{'Content-Type':types[path.extname(name)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(req.method==='HEAD'?undefined:bytes);}catch{return json(404,{error:'模块文件缺失'});}
 });
 server.requestTimeout=85000;server.headersTimeout=15000;return server;
}
if(require.main===module){
 const host=process.env.NORM_HOST||'127.0.0.1',port=Number(process.env.PORT||3457),token=process.env.NORM_API_TOKEN||'';
 if(!['127.0.0.1','localhost','::1'].includes(host)&&token.length<24){console.error('对外监听前请设置至少24位的 NORM_API_TOKEN，并通过HTTPS反向代理提供服务。');process.exitCode=1;}
 else if(!Number.isInteger(port)||port<1||port>65535){console.error('端口无效');process.exitCode=1;}
 else createApp().listen(port,host,()=>console.log(`规范查新服务已启动：http://${host}:${port}（停止：Ctrl+C）`));
}
module.exports={createApp};
