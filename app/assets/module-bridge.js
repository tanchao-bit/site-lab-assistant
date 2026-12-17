(()=>{'use strict';
 try{window.parent.SiteDesktopDialogs?.install(window);}catch{}
 window.suitePrompt=(message,value='')=>window.parent.SiteDesktopDialogs?.prompt?window.parent.SiteDesktopDialogs.prompt(message,value):Promise.resolve(window.prompt(message,value));
 const native=()=>window.plus||(window.parent!==window&&window.parent.plus);
 const shell=()=>{try{return window.parent.SiteLab;}catch{return null;}};
 const note=m=>{if(shell())shell().toast(m);else alert(m);};
 if(window.parent.DesktopFiles&&window.parent.ReportExcel&&typeof window.zipStore==='function'){
  const zip=window.zipStore;
  window.zipStore=function(entries){
   window.parent.ReportExcel.prepare(entries,shell().currentTool());
   return zip(entries);
  };
 }
 // Preserve real units and table sequence columns; the numeric folder prefix is navigation metadata only.
 document.title=document.title.replace(/^\d+[、.．]\s*/,'');
 document.addEventListener('click',async e=>{const a=e.target.closest('a[href]');if(!a)return;const plus=native();if(!plus)return;if(/^https?:/.test(a.href)){e.preventDefault();plus.runtime.openURL(a.href);}},true);
 if(typeof window.XLSX!=='undefined'&&document.getElementById('apiBase')){
  window.applySuiteService=function(base,token){state.settings.apiBase=base;document.getElementById('apiBase').value=base;document.getElementById('apiToken').value=token;persist();};
  const strip=document.createElement('div');strip.id='suiteConnectionNotice';strip.textContent=native()?'手机默认直接联网，未完成项可继续补查。':'优先核对官方来源，工标网仅补查。来源受限时保留结果并继续核对其余条目。';document.body.insertBefore(strip,document.body.firstChild);
  const originalGetApi=window.getApi;
  const isLocal=base=>{try{return ['localhost','127.0.0.1','[::1]'].includes(new URL(base).hostname);}catch{return false;}};
  window.getApi=function(){const configured=document.getElementById('apiBase').value.trim();if(native()&&(!configured||isLocal(configured)))return 'native-direct';if(isLocal(location.origin)&&(!configured||isLocal(configured)))return location.origin;return originalGetApi();};
  if(isLocal(document.getElementById('apiBase').value)){document.getElementById('apiBase').value='';state.settings.apiBase='';persist();}
  window.NormAppBridge={printHTML:({html,title})=>window.parent.SiteReports.showHTML(html,title,document.baseURI,{word:!window.parent.DesktopFiles}),saveFile:({blob,name})=>shell()?shell().saveFile(blob,name):Promise.reject(Error('应用文件服务不可用'))};
  const originalLookup=window.streamLookup;
  const originalRequestApi=window.requestApi;
  window.requestApi=async function(endpoint,body,signal){
   if(!native()||window.getApi()!=='native-direct')return originalRequestApi(endpoint,body,signal);
   if(endpoint==='/api/search')return window.NormDirect.search(body.code,body.name,signal,e=>logQuery(e.message,e.phase));
   const html=await window.NormDirect.requestPage('http://www.csres.com/',signal);
   if(/您无权访问|访问已经超出|访问已超出|访问过于频繁|请输入验证码/.test(html))throw Error('工标网暂时限制访问，请稍后补查');
   if(!/工标网|csres/i.test(html))throw Error('未取得工标网页面，请检查网络');
   return {service:'norm-search-v2',mode:'native-direct'};
  };
  const apiInput=document.getElementById('apiBase');apiInput.placeholder='默认留空，手机直接联网；电脑使用本机服务';
  window.streamLookup=async function(row,signal){const plus=native();if(!plus)return originalLookup(row,signal);if(window.getApi()==='native-direct')return window.NormDirect.search(row.code,row.name,signal,e=>logQuery(e.message,e.phase));return new Promise((resolve,reject)=>{const xhr=new plus.net.XMLHttpRequest();let settled=false;const finish=(error,data)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',abort);error?reject(error):resolve(data);};const abort=()=>{xhr.abort();const e=Error('查询已停止');e.name='AbortError';finish(e);};if(signal?.aborted)return abort();xhr.open('POST',window.getApi()+'/api/search');xhr.timeout=78000;xhr.setRequestHeader('Content-Type','application/json');const token=document.getElementById('apiToken').value;if(token)xhr.setRequestHeader('Authorization','Bearer '+token);xhr.onload=()=>{try{if(xhr.status!==200)throw Error('查询服务返回 '+xhr.status);finish(null,JSON.parse(xhr.responseText));}catch(e){finish(e);}};xhr.onerror=()=>finish(Error('无法连接查询服务，请检查网络、服务地址及认证'));xhr.ontimeout=()=>finish(Error('查询超时，未判定'));signal?.addEventListener('abort',abort,{once:true});xhr.send(JSON.stringify({code:row.code,name:row.name,stream:false}));});};
 }
 if(native()){
  const originalOpen=window.open;
  window.open=function(url,...args){if(url&&/^https?:/.test(url)){native().runtime.openURL(url);return null;}return originalOpen.call(window,url,...args);};
 }
})();
