'use strict';
const {app,BrowserWindow,ipcMain,dialog,clipboard,nativeImage,shell}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),http=require('node:http');
let server,win,origin;
if(process.argv.includes('--self-test'))app.setPath('userData',path.join(app.getPath('temp'),'jc-sitelab-qa-111'));
const base=app.isPackaged?process.resourcesPath:path.resolve(__dirname,'..');
const directory=path.join(base,'app');
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.wasm':'application/wasm'};
function local(event){if(!origin||!event.senderFrame?.url.startsWith(origin+'/'))throw Error('不允许此页面使用文件服务');}
ipcMain.on('dialog:message',(event,request)=>{
 let answer=false;
 try{local(event);if(!request||!['alert','confirm'].includes(request.kind)||typeof request.message!=='string')throw Error('请求无效');
 const confirm=request.kind==='confirm';const response=dialog.showMessageBoxSync(win,{type:confirm?'question':'info',title:'工地试验助手',message:request.message.slice(0,20000)||'提示',buttons:confirm?['取消','确定']:['确定'],defaultId:0,cancelId:0,noLink:true});answer=confirm?response===1:true;
 }catch{}finally{if(win&&!win.isDestroyed()&&win.isVisible()){win.focus();event.sender.focus();}event.returnValue=answer;}
});
async function saveBytes(bytes,name){const b=Buffer.from(bytes);if(!b.length||b.length>200*1024*1024)throw Error('导出文件为空或过大');const result=await dialog.showSaveDialog(win,{title:'保存文件',defaultPath:path.join(app.getPath('downloads'),path.basename(name).replace(/[\\/:*?"<>|]/g,'_'))});if(result.canceled)return {cancelled:true};await fs.writeFile(result.filePath,b);return {saved:true,path:result.filePath};}
ipcMain.handle('file:save',async(e,{bytes,name})=>{local(e);return saveBytes(bytes,name);});
ipcMain.handle('license:device',async e=>{local(e);const crypto=require('node:crypto');let identity;try{identity=await new Promise((ok,no)=>require('node:child_process').execFile('reg.exe',['query','HKLM\\SOFTWARE\\Microsoft\\Cryptography','/v','MachineGuid'],{windowsHide:true},(error,out)=>error?no(error):ok(out.match(/MachineGuid\s+REG_SZ\s+(\S+)/)?.[1])));}catch{}if(!identity){const p=path.join(app.getPath('userData'),'device-id');try{identity=await fs.readFile(p,'utf8');}catch{identity=crypto.randomUUID();await fs.mkdir(app.getPath('userData'),{recursive:true});await fs.writeFile(p,identity);}}return crypto.createHash('sha256').update('jc-sitelab-v1:'+identity).digest('hex').slice(0,32).toUpperCase();});
ipcMain.handle('license:now',e=>{local(e);return require(path.join(base,'service/license-clock.cjs')).clock();});
const allowedFile=n=>/\.(pdf|docx?|xlsx?|csv|json|png|jpe?g|webp|svg|txt|html)$/i.test(n);
ipcMain.handle('file:open',async(e,{name,bytes})=>{local(e);if(!allowedFile(name))throw Error('请用文件管理器打开此格式');const dir=path.join(app.getPath('temp'),'jc-sitelab-open');await fs.mkdir(dir,{recursive:true});const file=path.join(dir,Date.now()+'-'+path.basename(name).replace(/[\\/:*?"<>|]/g,'_'));const b=Buffer.from(bytes);if(!b.length||b.length>250*1024*1024)throw Error('文件为空或过大');await fs.writeFile(file,b);const error=await shell.openPath(file);if(error)throw Error(error);return true;});
ipcMain.handle('file:reveal',async(e,file)=>{local(e);if(typeof file!=='string'||!path.isAbsolute(file)||!allowedFile(file))throw Error('文件位置无效');await fs.access(file);shell.showItemInFolder(file);return true;});
ipcMain.handle('file:copy-image',(e,bytes)=>{local(e);const image=nativeImage.createFromBuffer(Buffer.from(bytes));if(image.isEmpty())throw Error('图片数据无效');clipboard.writeImage(image);return true;});
ipcMain.handle('report:pdf',async(e,{html,landscape})=>{local(e);if(typeof html!=='string'||html.length>60*1024*1024)throw Error('报告过大');const report=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});try{await report.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));return await report.webContents.printToPDF({printBackground:true,preferCSSPageSize:true,pageSize:'A4',landscape:!!landscape,margins:{top:0,bottom:0,left:0,right:0}});}finally{report.destroy();}});
if(!app.requestSingleInstanceLock())app.quit();else{
 app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.show();win.focus();}});
 app.whenReady().then(async()=>{
  const api=require(path.join(base,'service/server.cjs')).createApp({token:'',origins:[]});
  server=http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://'+req.headers.host);if(!['127.0.0.1','localhost'].includes(u.hostname)){res.writeHead(403);return res.end();}if(u.pathname.startsWith('/api/'))return api.emit('request',req,res);const file=path.resolve(directory,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));if(!file.startsWith(directory+path.sep)||!types[path.extname(file)]){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':types[path.extname(file)],'Cache-Control':'no-store'});res.end(await fs.readFile(file));}catch{res.end('File unavailable');}});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(3462,'127.0.0.1',resolve);});origin='http://127.0.0.1:3462';
  win=new BrowserWindow({show:!process.argv.includes('--self-test'),width:1320,height:900,minWidth:760,minHeight:600,title:'工地试验助手',icon:path.join(directory,'assets/app-icon.png'),autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
  win.webContents.setWindowOpenHandler(({url})=>{if(/^https?:/.test(url))shell.openExternal(url);return {action:'deny'};});
  win.webContents.on('will-navigate',(e,url)=>{if(!url.startsWith(origin+'/')){e.preventDefault();if(/^https?:/.test(url))shell.openExternal(url);}});
  await win.loadURL(origin+'/');
 }).catch(e=>{dialog.showErrorBox('启动失败',e.message);app.quit();});
 app.on('window-all-closed',()=>app.quit());app.on('before-quit',()=>server?.close());
}

