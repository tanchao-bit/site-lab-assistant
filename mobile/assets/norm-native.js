(function(){'use strict';
 const runtime=()=>window.plus||window.parent?.plus;
 function requestPage(url,signal){
  const u=new URL(url);
  if(!['www.csres.com','csres.com','std.samr.gov.cn'].includes(u.hostname)||u.username||u.password||u.port||!['http:','https:'].includes(u.protocol)||(u.hostname==='std.samr.gov.cn'&&u.protocol!=='https:'))return Promise.reject(Error('不允许的查询来源地址'));
  return new Promise((resolve,reject)=>{
   const plus=runtime();if(!plus?.net)return reject(Error('手机联网功能尚未就绪，请稍后重试'));
   const xhr=new plus.net.XMLHttpRequest();let settled=false;
   const finish=(error,value)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',abort);error?reject(error):resolve(value);};
   const abort=()=>{finish(Object.assign(Error('查询已停止'),{name:'AbortError'}));xhr.abort();};
   if(signal?.aborted)return abort();
   xhr.open('GET',url);xhr.timeout=12000;
   xhr.overrideMimeType('text/html; charset='+(u.hostname.includes('csres')?'gb18030':'utf-8'));
   xhr.setRequestHeader('Accept','text/html');
   xhr.onload=()=>{if(xhr.status!==200)return finish(Object.assign(Error('查询来源返回 '+xhr.status),{httpStatus:xhr.status}));const body=xhr.responseText||'';if(body.length>2*1024*1024)return finish(Error('查询来源响应过大'));finish(null,body);};
   xhr.onerror=()=>finish(Error('来源连接失败，请检查网络或稍后补查'));
   xhr.ontimeout=()=>finish(Error('查询来源连接超时'));
   signal?.addEventListener('abort',abort,{once:true});xhr.send();
  });
 }
 window.NormDirect={requestPage,search:(code,name,signal,progress)=>window.NormEngine.searchStandard(code,name,signal,requestPage,progress)};
})();
