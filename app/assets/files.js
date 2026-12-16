/* Shared file service. Android uses the system document picker (scoped storage). */
(()=>{'use strict';
 const nativeClick=HTMLAnchorElement.prototype.click;
 const cancelled=()=>Object.assign(Error('已取消'),{name:'AbortError'});
 const notice=m=>window.SiteLab?.toast(m);
 const android=()=>window.plus?.os.name==='Android';
 const mime=name=>({xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',xls:'application/vnd.ms-excel',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',svg:'image/svg+xml',json:'application/json',csv:'text/csv',html:'text/html'})[name.split('.').pop().toLowerCase()]||'application/octet-stream';
 const clean=n=>String(n||'导出文件').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,160);
 const base64=blob=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=()=>reject(Error('读取文件失败'));r.readAsDataURL(blob);});
 let serial=28000,busy=false;
 async function activityResult(intent,fallbackUri){
  if(busy)throw Error('请先完成当前文件选择');busy=true;
  const a=plus.android,activity=a.runtimeMainActivity();a.importClass(activity);
  const id=++serial,previous=activity.onActivityResult;
  return new Promise((resolve,reject)=>{
   activity.onActivityResult=(request,result,data)=>{
    if(request!==id){if(typeof previous==='function')previous(request,result,data);return;}
    activity.onActivityResult=previous;busy=false;
    if(result!==-1)return reject(cancelled());
    try{const uri=fallbackUri||(data&&a.invoke(data,'getData'));if(!uri)throw Error('没有选中文件');resolve(uri);}catch(e){reject(e);}
   };
   try{activity.startActivityForResult(intent,id);}catch(e){activity.onActivityResult=previous;busy=false;reject(e);}
  });
 }
 function intent(action,type){const a=plus.android,i=a.newObject('android.content.Intent',action);a.invoke(i,'addCategory','android.intent.category.OPENABLE');a.invoke(i,'setType',type);return i;}
 async function writeChunks(blob,output){
  const a=plus.android,encoded=await base64(blob);let written=0;
  // Native.js byte-array messages are bounded by the Android WebView bridge.
  // 1024 base64 chars = 768 bytes, safely below the documented 10 KB ceiling.
  for(let offset=0;offset<encoded.length;offset+=1024){
   const part=encoded.slice(offset,offset+1024),expected=part.length/4*3-(part.endsWith('==')?2:part.endsWith('=')?1:0);
   const bytes=a.invoke('android.util.Base64','decode',part,2);if(!bytes)throw Error('文件第 '+(offset/1024+1)+' 段编码失败');
   a.invoke(output,'write',bytes,0,expected);written+=expected;
   if(offset%32768===0){notice('正在保存文件 '+Math.round(written/blob.size*100)+'%');await new Promise(r=>setTimeout(r,0));}
  }
  a.invoke(output,'flush');if(written!==blob.size)throw Error('文件数据不完整');
 }
 async function writeUri(blob,uri){const a=plus.android,resolver=a.invoke(a.runtimeMainActivity(),'getContentResolver');const output=a.invoke(resolver,'openOutputStream',uri,'wt');if(!output)throw Error('无法写入所选位置');try{await writeChunks(blob,output);}finally{a.invoke(output,'close');}const descriptor=a.invoke(resolver,'openFileDescriptor',uri,'r');if(descriptor)try{const length=Number(a.invoke(descriptor,'getStatSize'));if(Number.isFinite(length)&&length>=0&&length!==blob.size)throw Error('文件未完整写入，请重新保存');}finally{a.invoke(descriptor,'close');}}
 async function save(blob,name){
  name=clean(name);if(!blob||typeof blob.arrayBuffer!=='function')throw Error('没有可保存的文件');
  if(window.DesktopFiles){const result=await DesktopFiles.save({name,bytes:await blob.arrayBuffer()});if(result.cancelled)throw cancelled();await saved(blob,name,{...result,location:result.path||'电脑所选文件夹'});return result;}
  if(android()){
   const i=intent('android.intent.action.CREATE_DOCUMENT',mime(name));plus.android.invoke(i,'putExtra','android.intent.extra.TITLE',name);
   const uri=await activityResult(i);await writeUri(blob,uri);const uriText=String(plus.android.invoke(uri,'toString'));try{const resolver=plus.android.invoke(plus.android.runtimeMainActivity(),'getContentResolver');plus.android.invoke(resolver,'takePersistableUriPermission',uri,3);}catch{}const result={uri:uriText,location:documentLocation(uriText)};await saved(blob,name,result);return result;
  }
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.dataset.systemDownload='true';document.body.append(a);nativeClick.call(a);a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);await saved(blob,name,{location:'浏览器下载列表（实际位置以浏览器设置为准）',browser:true});return {};
 }
 function documentLocation(uri){try{const text=decodeURIComponent(uri);const primary=text.match(/primary:([^?]+)/);if(primary)return '内部存储 / '+primary[1].replaceAll('/',' / ');if(text.includes('downloads'))return '系统下载目录（可在“已导出文件”中打开）';}catch{}return '系统文件选择器中你选择的位置';}
 async function saved(blob,name,result){
  let stored=false;const row={id:Date.now()+'-'+Math.random().toString(36).slice(2),name,blob,size:blob.size,date:Date.now(),tool:window.SiteLab?.currentTool?.()||'',...result};
  if(!name.startsWith('工地试验助手备份_'))try{await WorkspaceStore.put('exports',row);stored=true;await WorkspaceStore.put('records',{id:row.id,name:row.name,tool:row.tool,date:row.date});}catch(e){notice('文件已保存，但导出记录保存失败：'+e.message);}
  if(window.SiteLab?.fileSaved)SiteLab.fileSaved(row,stored);else notice('已保存：'+name+'；'+result.location);
 }
 async function openFile(row,share=false){
  if(window.DesktopFiles){if(share){if(row.path)return DesktopFiles.reveal(row.path);throw Error('请先另存到电脑，再查看保存位置');}return DesktopFiles.open({name:row.name,bytes:await row.blob.arrayBuffer()});}
  if(android()){
   const a=plus.android,activity=a.runtimeMainActivity(),cache=a.invoke(activity,'getExternalCacheDir');if(!cache)throw Error('文件缓存不可用，请重新另存');
   const file=a.newObject('java.io.File',cache,Date.now()+'-'+clean(row.name)),output=a.newObject('java.io.FileOutputStream',file);
   try{await writeChunks(row.blob,output);}finally{a.invoke(output,'close');}if(Number(a.invoke(file,'length'))!==row.blob.size)throw Error('文件准备不完整，请重试');
   const uri=a.invoke('androidx.core.content.FileProvider','getUriForFile',activity,a.invoke(activity,'getPackageName')+'.dc.fileprovider',file);
   const action=a.newObject('android.content.Intent',share?'android.intent.action.SEND':'android.intent.action.VIEW');
   if(share){a.invoke(action,'setType',mime(row.name));a.invoke(action,'putExtra','android.intent.extra.STREAM',uri);}else a.invoke(action,'setDataAndType',uri,mime(row.name));
   a.invoke(action,'addFlags',1);a.invoke(action,'setClipData',a.invoke('android.content.ClipData','newRawUri',row.name,uri));
   try{a.invoke(activity,'startActivity',a.invoke('android.content.Intent','createChooser',action,share?'分享文件':'打开文件'));}catch{throw Error('没有可打开此格式的应用，可选择分享或用 WPS 打开');}return;
  }
  if(share){const file=new File([row.blob],row.name,{type:mime(row.name)});if(navigator.canShare?.({files:[file]}))return navigator.share({files:[file],title:row.name});throw Error('此浏览器不支持文件分享，请另存后发送');}
  if(!/\.(pdf|png|jpe?g|webp)$/i.test(row.name))throw Error('请点击“另存到设备”，再用 Word、WPS 或对应软件打开');
  const url=URL.createObjectURL(row.blob);window.open(url,'_blank');setTimeout(()=>URL.revokeObjectURL(url),120000);
 }
 async function pick(accept){
  const a=plus.android;const imageOnly=accept&&accept.split(',').every(x=>/image\//.test(x.trim()));
  if(imageOnly&&await imageSource()==='camera')return capturePhoto();
  const uri=await activityResult(intent('android.intent.action.OPEN_DOCUMENT',imageOnly?'image/*':'*/*'));
  return readUri(uri);
 }
 async function readUri(uri){
  const a=plus.android;
  const resolver=a.invoke(a.runtimeMainActivity(),'getContentResolver');let name='导入文件',type=a.invoke(resolver,'getType',uri),expectedSize=-1;
  const cursor=a.invoke(resolver,'query',uri,null,null,null,null);
  if(cursor)try{if(a.invoke(cursor,'moveToFirst')){const index=a.invoke(cursor,'getColumnIndex','_display_name');if(index>=0)name=a.invoke(cursor,'getString',index);const si=a.invoke(cursor,'getColumnIndex','_size');if(si>=0&&!a.invoke(cursor,'isNull',si))expectedSize=Number(a.invoke(cursor,'getLong',si));if(expectedSize>100*1024*1024)throw Error('文件超过 100 MB');}}finally{a.invoke(cursor,'close');}
  // Keep binary copying inside Java. Mutable Java byte[] buffers must not cross
  // the Native.js boundary (some WebViews marshal them as detached JS arrays).
  const tempName='import-'+Date.now()+'-'+clean(name);
  const entry=await new Promise((resolve,reject)=>plus.io.requestFileSystem(plus.io.PRIVATE_DOC,fs=>fs.root.getFile(tempName,{create:true},resolve,reject),reject));
  const localPath=plus.io.convertLocalFileSystemURL('_doc/'+tempName);if(!localPath)throw Error('导入文件缓存不可用');
  const file=a.newObject('java.io.File',localPath),input=a.invoke(resolver,'openInputStream',uri),output=a.newObject('java.io.FileOutputStream',file);if(!input||!output)throw Error('无法读取文件');
  try{
   const src=a.invoke('java.nio.channels.Channels','newChannel',input),dest=a.invoke(output,'getChannel');let total=0,count;
   try{while((count=Number(a.invoke(dest,'transferFrom',src,total,1024*1024)))>0){total+=count;if(total>100*1024*1024)throw Error('文件超过 100 MB');}}finally{a.invoke(input,'close');a.invoke(output,'close');}
   if(!Number.isFinite(count))throw Error('系统文件读取失败');if(expectedSize>=0&&total!==expectedSize)throw Error('文件读取不完整，请重新选择');
   const encoded=await new Promise((resolve,reject)=>entry.file(f=>{const reader=new plus.io.FileReader();reader.onloadend=e=>{if(typeof e.target.result==='string')resolve(e.target.result.split(',')[1]);else reject(Error('文件读取失败'));};reader.onerror=()=>reject(Error('文件读取失败'));reader.readAsDataURL(f);},reject));
   const raw=atob(encoded),bytes=new Uint8Array(raw.length);for(let j=0;j<raw.length;j++)bytes[j]=raw.charCodeAt(j);
   if(bytes.length!==total)throw Error('文件读取不完整');return new File([bytes],name,{type:type||mime(name)});
  }finally{await new Promise(resolve=>entry.remove(resolve,resolve));}
 }
 let sourceDialog;
 function imageSource(){
  if(sourceDialog)return Promise.reject(Error('请先选择图片来源'));
  return new Promise((resolve,reject)=>{const cover=document.createElement('div');sourceDialog=cover;cover.id='imageSourcePicker';cover.setAttribute('role','dialog');cover.setAttribute('aria-modal','true');cover.setAttribute('aria-label','选择图片来源');cover.innerHTML='<div class="image-source-card"><strong>选择图片来源</strong><button data-source="camera">拍照</button><button data-source="album">选择图片</button><button data-source="cancel">取消</button></div>';document.body.append(cover);const finish=choice=>{cover.remove();sourceDialog=null;document.removeEventListener('keydown',escape);choice==='cancel'?reject(cancelled()):resolve(choice);};const escape=e=>{if(e.key==='Escape')finish('cancel');};document.addEventListener('keydown',escape);cover.onclick=e=>{const choice=e.target.dataset.source;if(choice)finish(choice);else if(e.target===cover)finish('cancel');};cover.querySelector('button').focus();});
 }
 async function capturePhoto(){
  const a=plus.android,activity=a.runtimeMainActivity(),cache=a.invoke(activity,'getExternalCacheDir');if(!cache)throw Error('无法创建拍照文件，请选择图片');
  const file=a.newObject('java.io.File',cache,'camera-'+Date.now()+'.jpg');a.invoke(file,'createNewFile');
  const uri=a.invoke('androidx.core.content.FileProvider','getUriForFile',activity,a.invoke(activity,'getPackageName')+'.dc.fileprovider',file);
  try{const capture=a.newObject('android.content.Intent','android.media.action.IMAGE_CAPTURE');a.invoke(capture,'putExtra','output',uri);a.invoke(capture,'addFlags',3);a.invoke(capture,'setClipData',a.invoke('android.content.ClipData','newRawUri','拍照',uri));await activityResult(capture,uri);if(Number(a.invoke(file,'length'))<=0)throw Error('没有取得拍摄照片，请重试');return await readUri(uri);}catch(e){if(e.name==='AbortError')throw e;throw Error('拍照失败：'+e.message+'；也可选择已有图片');}finally{a.invoke(file,'delete');}
 }
 async function copyImage(blob){
  if(window.DesktopFiles){await DesktopFiles.copyImage(await blob.arrayBuffer());return;}
  if(android()){
   const a=plus.android,activity=a.runtimeMainActivity(),resolver=a.invoke(activity,'getContentResolver');
   // The packaged DCloud FileProvider grants the receiving app access to this
   // one image. No photo-library or broad storage permission is needed.
   const cache=a.invoke(activity,'getExternalCacheDir');if(!cache)throw Error('无法使用图片缓存');
   const file=a.newObject('java.io.File',cache,'clipboard-'+Date.now()+'.png'),stream=a.newObject('java.io.FileOutputStream',file);
   if(!stream)throw Error('无法准备图片剪贴板');try{await writeChunks(blob,stream);}finally{a.invoke(stream,'close');}
   if(Number(a.invoke(file,'length'))!==blob.size)throw Error('复制图片未完整生成');
   const uri=a.invoke('androidx.core.content.FileProvider','getUriForFile',activity,a.invoke(activity,'getPackageName')+'.dc.fileprovider',file);if(!uri)throw Error('图片分享服务不可用');
   const clip=a.invoke('android.content.ClipData','newUri',resolver,'图片',uri),manager=a.invoke(activity,'getSystemService','clipboard');if(!clip||!manager)throw Error('系统剪贴板不可用');a.invoke(manager,'setPrimaryClip',clip);return;
  }
  if(!navigator.clipboard?.write||!window.ClipboardItem)throw Error('此浏览器不支持图片剪贴板，请下载图片');await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
 }
 async function openPDF(blob,name){
  const a=plus.android,activity=a.runtimeMainActivity(),cache=a.invoke(activity,'getExternalCacheDir');if(!cache)throw Error('无法使用报告缓存，请下载 PDF');
  const file=a.newObject('java.io.File',cache,Date.now()+'-'+clean(name)),output=a.newObject('java.io.FileOutputStream',file);
  try{await writeChunks(blob,output);}finally{a.invoke(output,'close');}if(Number(a.invoke(file,'length'))!==blob.size)throw Error('报告未完整生成，请重新下载');
  const uri=a.invoke('androidx.core.content.FileProvider','getUriForFile',activity,a.invoke(activity,'getPackageName')+'.dc.fileprovider',file);
  const view=a.newObject('android.content.Intent','android.intent.action.VIEW');a.invoke(view,'setDataAndType',uri,'application/pdf');a.invoke(view,'addFlags',1);
  try{a.invoke(activity,'startActivity',a.invoke('android.content.Intent','createChooser',view,'打开报告后选择打印'));}catch{throw Error('未能打开 PDF 阅读器，请使用“下载 PDF”后打开或发送到电脑打印');}
 }
 window.SiteFiles={save,pick,copyImage,openPDF,openFile,mime,android,notice,error:e=>{if(e.name!=='AbortError'){notice(e.message);console.error(e);}}};
})();
