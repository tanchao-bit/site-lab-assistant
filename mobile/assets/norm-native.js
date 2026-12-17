(()=>{'use strict';
 const runtime=()=>window.plus||window.parent?.plus;
 const approved=new Set(['std.samr.gov.cn','jtst.mot.gov.cn','ebook.chinabuilding.com.cn','www.ndls.org.cn']);
 const csres=h=>h==='www.csres.com'||h==='csres.com';
 const stopped=()=>new DOMException('已停止查询','AbortError');
 const until=new Map();
 let run;
 function read(key){try{return Number(sessionStorage.getItem('site-lab-query-'+key))||0;}catch{return 0;}}
 function save(key,value){try{sessionStorage.setItem('site-lab-query-'+key,String(value));}catch{}}
 function wait(ms,signal){
  if(signal?.aborted)throw stopped();
  if(ms<=0)return;
  return new Promise((resolve,reject)=>{
   function stop(){clearTimeout(timer);reject(stopped());}
   const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},ms);
   signal?.addEventListener('abort',stop,{once:true});
  });
 }
 // The normal GB18030 search page and a UTF-8 access warning can share the same URL.
 // On older HTML5+ runtimes only responseText is available.
 function pageText(xhr,isCs){
  const buffer=xhr.response;
  if(buffer instanceof ArrayBuffer){
   try{return new TextDecoder('utf-8',{fatal:true}).decode(buffer);}
   catch{return new TextDecoder('gb18030').decode(buffer);}
  }
  const body=xhr.responseText||'';
  if(isCs){
   const garbled=s=>new TextDecoder('gb18030').decode(new TextEncoder().encode(s));
   for(const s of ['访问超出允许范围','访问已经超出','访问已超出','访问超出','访问超过','访问频繁','访问过于频繁','请求过于频繁','访问受限','您无权访问','人机验证','安全验证','请输入验证码']){
    if(body.includes(garbled(s)))return '<title>访问受限</title>';
   }
  }
  return body;
 }
 async function requestPage(url,signal){
  const u=new URL(url),isCs=csres(u.hostname),host=isCs?'www.csres.com':u.hostname;
  if((!isCs&&!approved.has(host))||u.username||u.password||u.port||
     !(u.protocol==='https:'||(isCs&&u.protocol==='http:')))throw Error('不允许的查询来源地址');
  const plus=runtime();
  if(!plus?.net)throw Error('手机联网功能尚未就绪，请稍后重试');
  function cooldown(){
   if(isCs&&Math.max(read('cooldown'),until.get('cooldown')||0)>Date.now())
    throw Object.assign(Error('仍在工标网指定的等待期内'),{cooldown:true});
  }
  const interval=isCs?10000:host.endsWith('.gov.cn')?900:2500;
  for(;;){
   cooldown();
   const delay=Math.max(until.get(host)||0,read(host))-Date.now();
   if(delay<=0)break;
   await wait(delay,signal);
  }
  if(signal?.aborted)throw stopped();
  until.set(host,Date.now()+interval);save(host,until.get(host));
  return new Promise((resolve,reject)=>{
   const xhr=new plus.net.XMLHttpRequest();
   let settled=false,timer;
   function finish(error,value){
    if(settled)return;settled=true;clearTimeout(timer);
    signal?.removeEventListener('abort',abort);
    if(error)reject(error);else resolve(value);
   }
   function cancel(error){finish(error);try{xhr.abort();}catch{}}
   function abort(){cancel(stopped());}
   function fail(){
    const status=Number(xhr.status)||0;
    if(isCs&&[403,429].includes(status)){
     let v='';try{v=(xhr.getResponseHeader('Retry-After')||'').trim();}catch{}
     const end=/^\d+$/.test(v)?Date.now()+1000*Number(v):Date.parse(v);
     if(Number.isFinite(end)&&end>Date.now()){until.set('cooldown',end);save('cooldown',end);}
    }
    finish(Object.assign(Error(status?'查询来源返回 '+status:'来源连接失败，请检查网络或稍后补查'),{httpStatus:status}));
   }
   xhr.open('GET',u.href);xhr.timeout=12000;
   xhr.overrideMimeType?.('text/html; charset='+(isCs?'gb18030':'utf-8'));
   xhr.setRequestHeader('Accept','text/html');
   xhr.onload=()=>{
    if(settled)return;
    if(Number(xhr.status)!==200)return fail();
    try{
     if(xhr.responseURL&&new URL(xhr.responseURL).origin!==u.origin)throw Error('查询来源发生跨站跳转');
     const text=pageText(xhr,isCs);
     if(text.length>2*1024*1024)throw Error('查询来源响应过大');
     finish(null,text);
    }catch(e){finish(e);}
   };
   xhr.onerror=fail;
   xhr.ontimeout=()=>finish(Error('来源连接超时'));
   xhr.onabort=()=>finish(stopped());
   signal?.addEventListener('abort',abort,{once:true});
   timer=setTimeout(()=>cancel(Error('来源连接超时')),13000);
   try{xhr.send();}catch(e){finish(e);}
  });
 }
 function search(code,name,signal,progress,options={}){
  if(!options.runId||options.runId!==run?.id)run={id:options.runId,restricted:false};
  if(options.skipCsres)run.restricted=true;
  return window.NormEngine.searchStandard(code,name,signal,requestPage,progress,run);
 }
 async function test(signal){
  const html=await requestPage('https://std.samr.gov.cn/',signal);
  if(!/全国标准信息公共服务平台|国家标准信息公共服务平台/.test(html))throw Error('国家标准目录暂未响应，仍可尝试其他来源');
  return {service:'norm-search-v2',mode:'native-direct'};
 }
 window.NormDirect={requestPage,search,test};
})();
