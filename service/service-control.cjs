'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),{spawn,execFile}=require('node:child_process'),{randomUUID,randomBytes}=require('node:crypto');
const BUILD='20260913-portable-v5',SERVICE='norm-search-v2';
async function health(base){try{const r=await fetch(base+'/api/health',{signal:AbortSignal.timeout(1500)});return r.ok?await r.json():null;}catch{return null;}}
function openBrowser(base){execFile('cmd.exe',['/d','/c','start','',base],{windowsHide:true},e=>{if(e)console.log('请在浏览器打开 '+base);});}
async function saved(file){try{return JSON.parse(await fs.readFile(file,'utf8'));}catch{return null;}}
function owns(state,h,directory){return state&&h?.service===SERVICE&&h.instanceId===state.instanceId&&path.resolve(state.directory).toLowerCase()===path.resolve(directory).toLowerCase();}
async function stopService({directory=__dirname,port=3457}={}){
 const base='http://127.0.0.1:'+port,file=path.join(directory,'runtime',`.service-${port}.json`),h=await health(base);
 if(!h)return {stopped:false,message:'联网服务未运行。'};
 const state=await saved(file);if(!owns(state,h,directory))throw Error('当前端口是旧版后台或另一个文件夹启动的服务，未结束任何程序。请先关闭原来的后台；仅关闭网页不会关闭后台。');
 const r=await fetch(base+'/api/control/stop',{method:'POST',headers:{'Content-Type':'application/json','X-Norm-Control':state.token},body:'{}',signal:AbortSignal.timeout(5000)});
 if(!r.ok){const result=await r.json();throw Error(result.error||'后台暂不能关闭');}
 for(let i=0;i<30;i++){await new Promise(r=>setTimeout(r,100));if(!await health(base)){const current=await saved(file);if(current?.instanceId===state.instanceId)await fs.unlink(file).catch(()=>{});return {stopped:true,message:'联网服务已关闭，台账和历史记录保留。'};}}
 throw Error('已发送关闭请求，请稍后重试。');
}
async function startService({directory=__dirname,port=3457,open=true}={}){
 const base='http://127.0.0.1:'+port,file=path.join(directory,'runtime',`.service-${port}.json`),runtime=path.join(directory,'runtime','node.exe'),old=await health(base);
 if(old){const state=await saved(file);if(owns(state,old,directory)&&old.build===BUILD){if(open)openBrowser(base);return {base,reused:true};}if(owns(state,old,directory))await stopService({directory,port});else throw Error('旧版后台或另一个文件夹的服务仍占用 '+port+' 端口，请先关闭原后台再启动。没有清除台账，也没有结束其他程序。');}
 await fs.access(runtime);await fs.mkdir(path.dirname(file),{recursive:true});
 const instanceId=randomUUID(),token=randomBytes(32).toString('hex'),log=await fs.open(path.join(directory,'runtime','service.log'),'a');
 const child=spawn(runtime,[path.join(directory,'server.cjs')],{cwd:directory,detached:true,stdio:['ignore',log.fd,log.fd],windowsHide:true,env:{...process.env,PORT:String(port),NORM_HOST:'127.0.0.1',NORM_API_TOKEN:'',NORM_ALLOWED_ORIGINS:'',NORM_CONTROL_TOKEN:token,NORM_INSTANCE_ID:instanceId}});
 let spawnError;child.once('error',e=>{spawnError=e;});child.unref();await log.close();
 for(let i=0;i<30;i++){
  if(spawnError)throw spawnError;await new Promise(r=>setTimeout(r,200));const h=await health(base);
  if(h?.service===SERVICE&&h.instanceId===instanceId&&h.build===BUILD){await fs.writeFile(file,JSON.stringify({instanceId,token,directory:path.resolve(directory),pid:child.pid,port}));if(open)openBrowser(base);return {base,reused:false,pid:child.pid};}
  if(h&&h.instanceId!==instanceId)throw Error('端口已被另一个服务占用，未覆盖其控制信息。');
 }
 throw Error('服务未能启动，请查看 runtime/service.log；未清除台账和历史。');
}
module.exports={BUILD,SERVICE,startService,stopService};
