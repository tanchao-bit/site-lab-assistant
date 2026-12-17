'use strict';
const https=require('node:https'),http=require('node:http');
const network=require('./network.cjs');
const normalize=code=>String(code||'').normalize('NFKC').toUpperCase().replace(/[\s《》]/g,'').replace(/[∕／]/g,'/').replace(/：/g,':').replace(/[—–－]/g,'-').replace(/-(\d{2})$/,(_,y)=>'-'+(Number(y)>=30?'19':'20')+y);
function plain(s){return String(s||'').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&#x([a-f\d]+);/gi,(_,v)=>{const n=parseInt(v,16);return n<=0x10ffff?String.fromCodePoint(n):'';}).replace(/&#(\d+);/g,(_,v)=>+v<=0x10ffff?String.fromCodePoint(+v):'').replace(/\s+/g,' ').trim();}
function decodePage(bytes,contentType=''){
 const hint=contentType+' '+bytes.subarray(0,4096).toString('latin1');
 // Some refusal pages are UTF-8 even though normal search responses use GBK.
 if(!/charset\s*=\s*["']?gb(?:2312|k|18030)/i.test(hint)){
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{}
 }
 const text=new TextDecoder('gb18030').decode(bytes);
 if(!deniedPage(text)){
  const utf8=bytes.toString('utf8');
  if(deniedPage(utf8))return utf8;
 }
 return text;
}
function requestDirect(url,signal,redirects=0){
 const u=new URL(url);if(!['www.csres.com','csres.com','std.samr.gov.cn','jtst.mot.gov.cn',building.host,digital.host].includes(u.hostname)||u.port||u.username||u.password||!['http:','https:'].includes(u.protocol)||(!isCsres(u.hostname)&&u.protocol!=='https:'))throw Error('不允许的查询来源地址');
 return new Promise((resolve,reject)=>{
  // Use Node HTTPS for public catalogues unless the service has an explicit proxy.
  const explicitProxy=process.env.NORM_HTTP_PROXY||process.env.HTTP_PROXY||process.env.http_proxy;
  const agent=!isCsres(u.hostname)&&!explicitProxy?undefined:network.agentFor(u);
  const req=(u.protocol==='https:'?https:http).get(u,{agent,signal,timeout:10000,headers:{'User-Agent':'Mozilla/5.0','Accept':'text/html','Accept-Encoding':'identity','Accept-Language':'zh-CN,zh;q=0.9'}},res=>{
   if(res.statusCode>=300&&res.statusCode<400&&res.headers.location){res.resume();if(redirects>=3)return reject(Error('查询来源重定向过多'));try{const dest=new URL(res.headers.location,u);if(dest.hostname!==u.hostname)return reject(Error('查询来源发生跨站跳转'));resolve(requestDirect(dest.href,signal,redirects+1));}catch(e){reject(e);}return;}
   if(res.statusCode!==200){res.resume();return reject(Object.assign(Error('查询来源返回 '+res.statusCode),{httpStatus:res.statusCode,retryAfter:res.headers['retry-after']}));}
   const chunks=[];let length=0;res.on('data',b=>{length+=b.length;if(length>2*1024*1024){req.destroy(Error('查询来源响应过大'));return;}chunks.push(b);});
   res.on('end',()=>{try{resolve(decodePage(Buffer.concat(chunks),res.headers['content-type']));}catch(e){reject(e);}});res.on('error',reject);
  });req.on('timeout',()=>req.destroy(Error('查询来源连接超时')));req.on('error',reject);
 });
}
// Serial batch requests share a per-source minimum interval. No alternate route on failure.
const nextAt=new Map();
const isCsres=host=>host==='www.csres.com'||host==='csres.com';
let retryAfter=0;
async function requestPage(url,signal){
 const host=new URL(url).hostname;
 const csres=isCsres(host);
 const period=csres?10000:host.endsWith('.gov.cn')?900:2500;
 function respectLimit(){
  if(csres&&Date.now()<retryAfter)throw Object.assign(Error('仍在工标网指定的等待期内'),{cooldown:true});
 }
 respectLimit();
 const slot=Math.max(Date.now(),nextAt.get(host)||0);
 nextAt.set(host,slot+period);
 const wait=slot-Date.now();
 if(wait>0)await require('node:timers/promises').setTimeout(wait,undefined,{signal});
 respectLimit();
 try{return await requestDirect(url,signal);}
 catch(e){
  if(csres&&[403,429].includes(e.httpStatus)&&e.retryAfter){
   const until=/^\d+$/.test(e.retryAfter)?Date.now()+1000*Number(e.retryAfter):Date.parse(e.retryAfter);
   if(Number.isFinite(until))retryAfter=Math.max(retryAfter,until);
  }
  throw e;
 }
}
function parseResults(html){
 const lower=html.toLowerCase(),rows=[],seen=new Set();const markers=[...html.matchAll(/mClk\s*\(\s*(\d+)\s*\)/gi),...html.matchAll(/href\s*=\s*["']?\/?detail\/(\d+)\.html/gi)].sort((a,b)=>a.index-b.index);for(const m of markers){
  const id=m[1];if(seen.has(id))continue;seen.add(id);const start=lower.lastIndexOf('<tr',m.index),end=lower.indexOf('</tr>',m.index);if(start<0||end<0)continue;
  const row=html.slice(start,end),cells=[...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(v=>plain(v[1]));
  if(cells.length>=6&&!cells[0])cells.shift();
  if(cells.length>=5)rows.push({id,code:cells[0],name:cells[1],impDate:cells[3],statusText:cells.slice(4).join(' ')});
 }return rows;
}
function detailField(html,label){const re=new RegExp('<(?:strong|STRONG)>'+label+'[：:]<\\/(?:strong|STRONG)>[\\s\\S]{0,200}?<\\/td>\\s*<td\\b[^>]*>([\\s\\S]*?)<\\/td>','i');return plain(html.match(re)?.[1]||html.match(new RegExp(label+'[：:]([\\s\\S]{0,1000}?)<\\/td>','i'))?.[1]||'');}
function parseDetail(html){
 const code=detailField(html,'标准编号')||plain(html.match(/标准编号[：:]([\s\S]{0,500}?)<\/td>/i)?.[1]||''),name=detailField(html,'中文名称')||detailField(html,'标准名称')||plain(html.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i)?.[1]||'');
 const replacementSection=html.match(/替代情况[：:][\s\S]{0,3000}?<\/tr>/i)?.[0]||'';
 // Only “被 … 代替” establishes a replacement. “替代 …” names older standards.
 const partial=/部分|局部|条文|条款/.test(plain(replacementSection));
 const m=!partial&&replacementSection.match(/被\s*([^<>;；]{0,40})<a\b[^>]*href\s*=\s*["']?\/detail\/(\d+)\.html["']?[^>]*>([\s\S]*?)<\/a>\s*代替/i);
 const previous=partial?[]:plain(replacementSection).replace(/被.*?代替/g,'').match(/(?:全部)?(?:代替|替代)\s*([^；;]*)/)?.[1].match(/[A-Z]+(?:\/[A-Z]+)*\s*[A-Z]?\s*\d+(?:\.\d+)*-\d{2,4}/g)||[];
 return {code,name,replaces:previous,status:interpretStatus(detailField(html,'标准状态')),pubDate:detailField(html,'发布日期').match(/\d{4}-\d{2}-\d{2}/)?.[0]||'',impDate:detailField(html,'实施日期').match(/\d{4}-\d{2}-\d{2}/)?.[0]||'',newCode:m?plain(m[1]+' '+m[3]):'',newId:m?.[2]||''};
}
// Both public directories return a list of standards alongside projects and plans.
// Only BV_GB / BV_HB entries from the expected directory are evidence.
const directories={
 national:{host:'std.samr.gov.cn',type:'BV_GB',path:'/gb/search/gbDetailed',name:'全国标准信息公共服务平台'},
 industry:{host:'std.samr.gov.cn',type:'BV_HB',path:'/hb/search/stdHBDetailed',name:'全国标准信息公共服务平台（行业标准）'},
 traffic:{host:'jtst.mot.gov.cn',type:'BV_HB',path:'/hb/search/stdHBDetailed',name:'交通运输标准化信息系统'}
};
const notices=require('./norm-notices.json');
const fullCode=s=>/^[A-Z][A-Z0-9/:.-]*\d-(?:19|20)\d{2}$/.test(normalize(s));
function route(code){
 const id=normalize(code);
 if(/^(?:JTG|JT\/T|JTJ|JTS)/.test(id))return 'traffic';
 if(/^(?:JGJ|JG\/T|CJJ|GB(?:\/T)?5\d{4}(?:[.-]|$))/.test(id))return 'housing';
 if(/^GB(?:\/[TZ])?\d/.test(id))return 'national';
 if(/^[A-Z]{2,5}(?:\/[A-Z]+)+\d/.test(id))return 'industry';
 return '';
}
function interpretStatus(value){
 const s=plain(value).replace(/\s/g,'');
 if(/部分|局部|条款|条文|拟废止|即将|尚未|未实施|将于|非现行|不再现行/.test(s))return '';
 if(/^(?:作废|已作废|废止|已废止|被代替|已被代替)$/.test(s))return 'obsolete';
 return /^(?:现行|现行有效)$/.test(s)?'valid':'';
}
function parseOfficialResults(html,dir=directories.national){
 html=html.replace(/<\/?sacinfo\b[^>]*>/gi,'');
 const list=[];
 for(const m of html.matchAll(/<a\b([^>]*\btid=["']BV_(?:GB|HB)["'][^>]*)>([\s\S]*?)<\/a>/gi)){
  const id=m[1].match(/\bpid=["']([a-f0-9]+)["']/i)?.[1];
  if(!id||!m[1].includes(dir.type))continue;
  const code=plain(m[2].match(/<span\b[^>]*class=["']en-code["'][^>]*>([\s\S]*?)<\/span>/i)?.[1]);
  const row=html.slice(m.index+m[0].length).split(/<\/tr>|<a\b/i,1)[0];
  const status=interpretStatus(row.match(/<span\b[^>]*class=["']s-status[^"']*["'][^>]*>([^<]+)<\/span>/i)?.[1]);
  if(code)list.push({code,name:plain(m[2]).replace(code,'').trim(),status,url:'https://'+dir.host+dir.path+'?id='+id});
 }
 return list;
}
function parseOfficialDetail(html,dir=directories.national){
 const field=label=>plain(html.match(new RegExp('<dt\\b[^>]*>\\s*'+label+'\\s*<\\/dt>\\s*<dd\\b[^>]*>([\\s\\S]*?)<\\/dd>','i'))?.[1]);
 const current=html.split('当前标准')[1]?.split('基础信息')[0]||'';
 const part=current.split('被以下标准替代')[1]||'';
 const replacements=[];
 for(const m of part.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=<\/p>|<a\b|$)/gi)){
  const code=plain(m[2]);
  if(!fullCode(code)||!/(全部代替|全部替代)/.test(plain(m[3])))continue;
  try{
   const url=new URL(m[1].replace(/&amp;/g,'&'),'https://'+dir.host);
   if(url.origin==='https://'+dir.host&&url.pathname===dir.path&&/^\?id=[a-f0-9]+$/i.test(url.search))replacements.push({code,url:url.href});
  }catch{}
 }
 const statusText=html.match(/var\s+STATE\s*=\s*['"]([^'"]+)['"]/)?.[1]||
  current.match(/<span\b[^>]*class="s-status[^"]*"[^>]*>([^<]+)<\/span>/i)?.[1];
 return {code:field('标准号'),name:plain(html.match(/<div class="page-header"[^>]*>\s*<h4[^>]*>([\s\S]*?)<\/h4>/i)?.[1]),
  status:interpretStatus(statusText),upcoming:/即将实施|尚未实施/.test(statusText),pubDate:field('发布日期').match(/\d{4}-\d{2}-\d{2}/)?.[0]||'',
  impDate:field('实施日期').match(/\d{4}-\d{2}-\d{2}/)?.[0]||'',replacements,replaces:field('全部代替标准')};
}
function noticeFor(code){
 // A dated repeal is evidence for the old edition only, never proof the new one is still current.
 const n=notices.find(v=>normalize(v.code)===normalize(code));
 if(!n||!effective(n.newImpDate))return null;
 return {status:'updated',matchedCode:n.code,matchedName:n.name,newCode:n.newCode,newName:n.newName,newPubDate:n.newPubDate||'',newImpDate:n.newImpDate,
  sourceName:(route(code)==='traffic'?'交通运输部':'住房城乡建设部')+'公告（本地索引）',sourceUrl:n.sourceUrl,
  message:'公告明确原版于 '+n.newImpDate+' 废止，同期实施 '+n.newCode+'。新版后续状态需另查。'};
}
const editionYear=code=>Number(normalize(code).match(/-(\d{4})$/)?.[1]||0);
const series=code=>normalize(code).replace(/-\d{4}$/,'');
const effective=date=>!!date&&Date.parse(date+'T00:00:00+08:00')<=Date.now();
function namesOldEdition(field,code){
 // Split complete identifiers only. A part, a different year or a substring is not a match.
 return String(field||'').split(/[，,;；、\n]+/).some(s=>normalize(s)===normalize(code));
}
function newerRows(rows,code,name){
 return rows.filter(r=>fullCode(r.code)&&normalize(r.code)!==normalize(code)&&
  editionYear(r.code)>=editionYear(code)&&r.status!=='obsolete'&&
  (series(r.code)===series(code)||(nameKey(name)&&nameKey(r.name)===nameKey(name))));
}
function reviewConflict(match,dir,reason,candidates=[]){
 return {status:'',reviewOnly:true,matchedCode:match?.code||'',matchedName:match?.name||'',
  sourceName:dir.name,sourceUrl:match?.url||candidates[0]?.url||'',message:reason+'，待核实。',
  candidates:candidates.map(r=>({code:r.code,name:r.name,sourceUrl:r.url}))};
}
function publishedEdition(old,next,url){
 return {...old,newCode:next.code,newName:next.name,newPubDate:next.pubDate||'',newImpDate:next.impDate,
  newSourceUrl:url,validUntil:next.impDate,upcoming:true,
  message:'新版已发布，尚未实施。'+next.code+' 将于 '+next.impDate+' 实施，当前版本仍现行。'};
}
function futureEdition(d){
 return d.impDate&&Number.isFinite(Date.parse(d.impDate))&&!effective(d.impDate)&&
  (d.pubDate?effective(d.pubDate):d.upcoming)&&d.status!=='obsolete';
}
function officialListUrl(q,dir){
 return 'https://'+dir.host+'/search/stdPage?'+(dir===directories.traffic?'tid=&q='+encodeURIComponent(q)+'&op=':'q='+encodeURIComponent(q));
}
async function checkSuccessors(code,match,dir,candidates,signal,get){
 let ambiguous=candidates.length>5;
 const links=[];
 for(const c of candidates.slice(0,5)){
  let d;
  try{d=parseOfficialDetail(await get(c.url,signal),dir);}
  catch{ambiguous=true;continue;}
  if(normalize(d.code)!==normalize(c.code)){ambiguous=true;continue;}
  const replaces=namesOldEdition(d.replaces,code);
  if(d.impDate&&!effective(d.impDate)){
   if(replaces&&match?.status==='valid'){
    match.validUntil=d.impDate;
    if(futureEdition(d))links.push({c,d,future:true});
   }
   continue;
  }
  if(!replaces||d.status!=='valid'||!effective(d.impDate)){
   ambiguous=true;continue;
  }
  links.push({c,d});
 }
 if(links.length===1&&!ambiguous){
  const {c,d,future}=links[0];
  const next={...d,name:d.name||c.name};
  if(future)return publishedEdition({status:'valid',matchedCode:match.code,matchedName:match.name,
   sourceName:dir.name,sourceUrl:match.url},next,c.url);
  return {status:'updated',matchedCode:match?.code||code,matchedName:match?.name||'',
   newCode:d.code,newName:next.name,newImpDate:d.impDate,newPubDate:d.pubDate,
   sourceName:dir.name,sourceUrl:match?.url||c.url,newSourceUrl:c.url,
   message:'新版详情列明全部代替 '+code+'，'+d.code+' 已于 '+d.impDate+' 实施。'};
 }
 if(links.length>1||ambiguous)
  return reviewConflict(match,dir,'发现较新版本，但未能确认唯一、已生效的整本替代关系',candidates);
 return null;
}
// Some HB entries list successors only on the *new* edition under 全部代替标准.
async function fillReplacement(result,code,rows,dir,signal,get){
 const match={code,name:result.matchedName,status:'obsolete',url:result.sourceUrl};
 let pool=rows;
 try{
  if(!newerRows(pool,code,match.name).length&&match.name){
   pool=parseOfficialResults(await get(officialListUrl(match.name,dir),signal),dir);
  }
  const choices=newerRows(pool,code,match.name);
  const verified=await checkSuccessors(code,match,dir,choices,signal,get);
  if(verified?.status==='updated')return {...result,...verified,sourceName:result.sourceName};
  if(verified?.candidates)result.candidates=verified.candidates;
 }catch{result.message+='；新版详情暂未取得';}
 return result;
}
async function officialSearch(code,name,signal,get,dir){
 const list=async q=>parseOfficialResults(await get(officialListUrl(q,dir),signal),dir);
 const rows=await list(code);
 const same=r=>normalize(r.code)===normalize(code);
 let match=rows.find(same);
 if(new Set(rows.filter(same).map(r=>r.status)).size>1)
  return reviewConflict(match,dir,'同一完整编号出现互相矛盾的状态');
 // The traffic directory can list the old and new numbers as current simultaneously.
 // Use its canonical title, not the possibly mistyped name from the ledger.
 const trafficCheck=dir===directories.traffic&&match?.status==='valid';
 const title=(match?.name||name).replace(/[《》]/g,'').trim();
 let pool=rows;
 if((trafficCheck||!match)&&title){
  let byName;
  try{byName=await list(title);}
  catch(e){
   if(trafficCheck)return reviewConflict(match,dir,'交通目录版本复核未完成：'+e.message);
   throw e;
  }
  if(trafficCheck&&(!byName.length||byName.some(r=>same(r)&&r.status!=='valid')))
   return reviewConflict(match,dir,'交通目录的编号与名称查询未能相互印证',byName);
  match=match||byName.find(same);
  pool=[...new Map([...rows,...byName].map(r=>[normalize(r.code)+'|'+r.url,r])).values()];
  if(trafficCheck&&!byName.some(same)&&!newerRows(byName,code,title).length)
   return reviewConflict(match,dir,'交通目录名称查询未返回该版本');
 }
 if(!match||match.status==='valid'){
  if(trafficCheck&&!title)return reviewConflict(match,dir,'缺少可用于版本复核的官方名称');
  const candidates=newerRows(pool,code,match?.name||title);
  const replacement=await checkSuccessors(code,match,dir,candidates,signal,get);
  if(replacement)return replacement;
 }
 if(!match)return null;
 let first=match;
 if(first.status!=='valid'){
  try{
   const d=parseOfficialDetail(await get(match.url,signal),dir);
   if(normalize(d.code)!==normalize(code)||!d.status||d.status==='valid'&&d.impDate&&!effective(d.impDate)||match.status&&match.status!==d.status)return reviewConflict(match,dir,'官方详情与列表的编号或状态不一致');
   first=d;
  }catch(e){if(signal?.aborted||match.status!=='obsolete')throw e;}
 }
 const result={status:first.status,validUntil:match.validUntil,matchedCode:first.code,matchedName:first.name||match.name,sourceName:dir.name,sourceUrl:match.url,
  message:first.status==='valid'?'官方目录明确标为现行':'官方目录明确标为废止',replacementChain:[]};
 // National entries can point forward to a renumbered replacement missing
 // from the original number search. The old page states "全部代替".
 if(first.status==='valid'&&dir===directories.national&&!first.validUntil){
  try{
   const current=parseOfficialDetail(await get(match.url,signal),dir);
   if(same(current)){
    if(current.status==='obsolete')return reviewConflict(match,dir,'官方列表与详情的状态不一致');
    if(current.status==='valid'&&current.replacements.length===1){
     const next=current.replacements[0];
     const detail=parseOfficialDetail(await get(next.url,signal),dir);
     if(normalize(detail.code)===normalize(next.code)&&detail.name&&
        (!detail.replaces||namesOldEdition(detail.replaces,code))){
      if(futureEdition(detail))return publishedEdition(result,detail,next.url);
      if(detail.status==='valid'&&effective(detail.impDate))
       return {...result,status:'updated',newCode:detail.code,newName:detail.name,newPubDate:detail.pubDate,
        newImpDate:detail.impDate,newSourceUrl:next.url,message:'官方详情明确 '+detail.code+' 已全部代替 '+code+'。'};
     }
    }
   }
  }catch{ /* A failed supplementary lookup cannot cancel a verified list entry. */ }
 }
 let detail=first;
 const seen=new Set([normalize(code)]);
 for(let i=0;i<6&&detail.status==='obsolete'&&detail.replacements?.length===1;i++){
  const next=detail.replacements[0];
  if(seen.has(normalize(next.code)))break;
  seen.add(normalize(next.code));
  result.replacementChain.push(next.code);
  Object.assign(result,{status:'updated',newCode:next.code,newName:'',newPubDate:'',newImpDate:'',newSourceUrl:next.url});
  try{
   detail=parseOfficialDetail(await get(next.url,signal),dir);
   if(normalize(detail.code)!==normalize(next.code))break;
   Object.assign(result,{newName:detail.name||pool.find(r=>normalize(r.code)===normalize(next.code))?.name||'',newPubDate:detail.pubDate,newImpDate:detail.impDate});
  }catch{
   result.newName=pool.find(r=>normalize(r.code)===normalize(next.code))?.name||'';
   break;
  }
 }
 if(result.status==='obsolete'&&!result.newCode)return fillReplacement(result,code,pool,dir,signal,get);
 if(result.replacementChain.length)result.message+='；全部替代关系：'+[code,...result.replacementChain].join(' → ');
 return result;
}
// Public catalogue result pages, not book contents. Keep each status scoped to its own title.
const building={
 name:'国标电子书库',host:'ebook.chinabuilding.com.cn',
 query:code=>'https://ebook.chinabuilding.com.cn/zbooklib/search?SiteID=1&contentType=book&fieldType=Bookcode&SearchKey='+encodeURIComponent(normalize(code)),
 parse(html){
  const rows=[];
  for(const item of html.split(/<h4\b[^>]*class=["']search-tit\b[^"']*["'][^>]*>/i).slice(1)){
   const head=item.split(/<\/h4>/i,1)[0];
   const link=head.match(/<a\b[^>]*href=["'](?:https:\/\/ebook\.chinabuilding\.com\.cn)?\/zbooklib\/book\/detail\/show\?SiteID=1&(?:amp;)?bookID=(\d+)["'][^>]*>([\s\S]*?)<\/a>\s*<span\b[^>]*>([^<]+)<\/span>/i);
   if(!link)continue;
   const label=plain(link[2]).match(/^(.+?-\d{2,4})\s*[：:]\s*(.+)$/);
   if(!label)continue;
   const dates=plain(item.slice(head.length,head.length+700));
   const imp=dates.match(/实施日期[：:]\s*(\d{4}-\d\d-\d\d)/)?.[1];
   const end=dates.match(/废止日期[：:]\s*(\d{4}-\d\d-\d\d)/)?.[1];
   const status=interpretStatus(link[3]);
   rows.push({code:label[1],name:label[2],status,validUntil:end,
    inconsistent:status==='valid'&&(imp&&!effective(imp)||end&&effective(end))||status==='obsolete'&&end&&!effective(end),
    url:'https://ebook.chinabuilding.com.cn/zbooklib/book/detail/show?SiteID=1&bookID='+link[1]});
  }
  return rows;
 }
};
const digital={
 name:'国家数字标准馆',host:'www.ndls.org.cn',
 query:code=>'https://www.ndls.org.cn/standard/index?keyword='+encodeURIComponent(code.replace(/\s*:\s*/g,':')),
 parse(html){
  const rows=[];
  for(const item of html.split(/<div\b[^>]*class=["']list-item["'][^>]*>/i).slice(1)){
   const label=item.match(/<span\b[^>]*class=["']label["'][^>]*>([^<]+)<\/span>/i);
   const title=item.match(/<a\b[^>]*href=["']\/standard\/detail\/([a-f0-9]{32})["'][^>]*>([\s\S]*?)<\/a>\s*<div\b[^>]*class=["']title2["'][^>]*data-id=["']\1["'][^>]*>([\s\S]*?)<\/div>/i);
   if(!label||!title)continue;
   rows.push({code:plain(title[2]),name:plain(title[3]),status:interpretStatus(label[1]),
    url:'https://www.ndls.org.cn/standard/detail/'+title[1]});
  }
  return rows;
 }
};
// The public NDLS detail view embeds its record as JSON. Read only the record
// bound to the requested title, never execute page scripts or use related titles.
function digitalDetail(html,row){
 const raw=html.match(/\b(?:let|const|var)\s+standard\s*=\s*(\{[^\r\n]*\})\s*;/)?.[1];
 if(!raw)return null;
 let data;
 try{data=JSON.parse(raw);}catch{return null;}
 if(!data||row.url!=='https://www.ndls.org.cn/standard/detail/'+data.yf001||
    normalize(data.a100)!==normalize(row.code)||nameKey(data.a298)!==nameKey(row.name))return null;
 return {code:data.a100,name:data.a298,status:interpretStatus(data.a000),pubDate:data.a101||'',impDate:data.a205||'',
  upcoming:/即将实施|尚未实施/.test(data.a000),until:data.a206||'',next:data.a461list,previous:data.a462list};
}
async function libraryReplacement(result,code,signal,get){
 // A bare list of similar titles cannot replace the two linked catalogue entries.
 try{
  const rows=digital.parse(await get(digital.query(code),signal));
  const old=rows.find(r=>normalize(r.code)===normalize(code));
  if(!old||old.status!==result.status)return result;
  const d=digitalDetail(await get(old.url,signal),old);
  if(!d||d.status!==old.status||!Array.isArray(d.next)||d.next.length!==1)return result;
  const nextCode=String(d.next[0]).match(/^被\s*(.+?)\s*(?:全部)?(?:代替|替代)$/)?.[1];
  if(!fullCode(nextCode)||normalize(code)===normalize(nextCode))return result;
  let target=rows.find(r=>normalize(r.code)===normalize(nextCode));
  if(!target)target=digital.parse(await get(digital.query(nextCode),signal)).find(r=>normalize(r.code)===normalize(nextCode));
  if(!target)return result;
  const next=digitalDetail(await get(target.url,signal),target);
  if(!next||!Array.isArray(next.previous)||!next.previous.some(c=>normalize(c)===normalize(code))||
     d.until&&d.until!==next.impDate||target.status!==next.status)return result;
  if(old.status==='valid'&&futureEdition(next))return publishedEdition(result,next,target.url);
  if(old.status==='obsolete'&&next.status==='valid'&&effective(next.impDate))
   return {...result,status:'updated',newCode:next.code,newName:next.name,newPubDate:next.pubDate,
    newImpDate:next.impDate,newSourceUrl:target.url,message:'国家数字标准馆新旧版详情相互印证，'+next.code+' 已代替 '+code+'。'};
 }catch{ /* Keep an independently established status when detail pages are unavailable. */ }
 return result;
}
function catalogueResult(html,source,code){
 const rows=source.parse(html.replace(/<!--[\s\S]*?-->/g,''));
 const matches=rows.filter(r=>normalize(r.code)===normalize(code));
 const match=matches[0];
 if(!match)return null;
 if(matches.some(r=>r.inconsistent||r.status!==match.status||nameKey(r.name)!==nameKey(match.name)))
  return reviewConflict(match,source,'目录的状态、日期或名称相互矛盾');
 if(!match.name||!match.status)return null;
 const newer=newerRows(rows,code,match.name);
 if(match.status==='valid'&&newer.length)return {...reviewConflict(match,source,'目录另有新版，未确认整本替代关系',newer),checkFuture:true};
 return {status:match.status,matchedCode:match.code,matchedName:match.name,validUntil:match.validUntil,
  sourceName:source.name,sourceUrl:match.url,message:source.name+'完整编号标为'+(match.status==='valid'?'现行':'废止，替代情况需核对')};
}
// 住建部 2021 年第 167 号公告附件 2。仅提示条文，绝不推断整本状态。
const clauseNotices=new Map([['JGJ55-2011','6.2.5'],['GB50164-2011','6.1.2']]);
async function csresSearch(code,name,signal,fetchPage){
 // csres currently serves this public search over HTTP, not HTTPS.
 const searchUrl='http://www.csres.com/s.jsp?keyword='+gbkQuery(code)+'&pageNum=1';
 const list=parseResults(await fetchPage(searchUrl,signal));
 const match=list.find(r=>normalize(r.code)===normalize(code));
 const found=new Map(list.map(r=>[r.id,r]));
 if(!match)return {status:'',sourceUrl:searchUrl,message:'未找到完整编号一致的标准，请核对原编号或手动核查。',candidates:[...found.values()].slice(0,12).map(r=>({code:r.code,name:r.name}))};
 let status=interpretStatus(match.statusText);
 const other=newerRows(list.map(r=>({...r,status:interpretStatus(r.statusText)})),code,match.name);
 const conflict=list.some(r=>normalize(r.code)===normalize(code)&&interpretStatus(r.statusText)==='obsolete');
 if(status==='valid'&&!conflict&&other.length===1&&/即将实施|尚未实施|未实施/.test(other[0].statusText)){
  const next=other[0],url='http://www.csres.com/detail/'+next.id+'.html';
  try{
   const d=parseDetail(await fetchPage(url,signal));
   if(normalize(d.code)===normalize(next.code)&&futureEdition({...d,upcoming:true})&&
      d.replaces.some(previous=>normalize(previous)===normalize(code))){
    return publishedEdition({status:'valid',matchedCode:match.code,matchedName:match.name,
     sourceUrl:'http://www.csres.com/detail/'+match.id+'.html',sourceName:'工标网'},{...d,name:d.name||next.name},url);
   }
  }catch{ /* Keep the conflict for manual review. */ }
 }
 if(status==='valid'&&(other.length||conflict))
  return reviewConflict({...match,url:'http://www.csres.com/detail/'+match.id+'.html'},{name:'工标网'},'工标网存在不同版本或相互冲突的状态',other.map(r=>({...r,url:'http://www.csres.com/detail/'+r.id+'.html'})));
 const sourceUrl='http://www.csres.com/detail/'+match.id+'.html';
 const result={status,matchedCode:match.code,matchedName:match.name,sourceUrl,sourceName:'工标网',message:'工标网：'+match.statusText,newCode:'',newName:'',newPubDate:'',newImpDate:'',replacementChain:[]};
 const seen=new Set([normalize(code)]);let detailUrl=sourceUrl,current=match;
 if(status==='obsolete')for(let depth=0;depth<6;depth++){
  let d;try{d=parseDetail(await fetchPage(detailUrl,signal));}catch{result.message+='；详情未取得，替代情况待核实。';break;}
  if(normalize(d.code)!==normalize(current.code)||!fullCode(d.newCode)||seen.has(normalize(d.newCode)))break;seen.add(normalize(d.newCode));
  const nextUrl='http://www.csres.com/detail/'+d.newId+'.html';result.status='updated';result.newCode=d.newCode;result.newName='';result.newPubDate='';result.newImpDate='';result.newSourceUrl=nextUrl;result.replacementChain.push(d.newCode);
  try{const next=parseDetail(await fetchPage(nextUrl,signal));const listed=[...found.values()].find(r=>normalize(r.code)===normalize(d.newCode));if(normalize(next.code)===normalize(d.newCode)){result.newName=next.name||listed?.name||'';result.newPubDate=next.pubDate;result.newImpDate=next.impDate;}if(normalize(next.code)!==normalize(d.newCode)||next.status!=='obsolete'||!next.newCode)break;detailUrl=nextUrl;current=listed||next;}catch{break;}
 }
 if(result.replacementChain.length)result.message+='；替代关系：'+[code,...result.replacementChain].join(' → ');
 return result;
}
let gbkMap;
function gbkQuery(s){
 if(!gbkMap){gbkMap=new Map();const decoder=new TextDecoder('gb18030');for(let a=129;a<=254;a++)for(let b=64;b<=254;b++)if(b!==127){const ch=decoder.decode(Uint8Array.of(a,b));if(ch.length===1&&ch!=='�')gbkMap.set(ch,[a,b]);}}
 return [...s].map(c=>c.charCodeAt(0)<128?encodeURIComponent(c):(gbkMap.get(c)||[]).map(b=>'%'+b.toString(16).toUpperCase()).join('')).join('');
}
const nameKey=s=>String(s||'').replace(/[（(]附条文说明[）)]/g,'').replace(/[\s《》〈〉:：、，,。.;；（）()—–-]/g,'').toLowerCase();
// A name can identify a missing number, but never establishes a replacement on its own.
function pickTitle(rows,code,title,source){
 const same=rows.filter(r=>fullCode(r.code)&&nameKey(r.name)===nameKey(title));
 const exact=same.filter(r=>normalize(r.code)===normalize(code));
 const pool=exact.length?exact:same;
 if(!pool.length)return null;
 const r=pool[0],candidates=pool.slice(0,12).map(c=>({code:c.code,name:c.name,sourceUrl:c.url}));
 // A volume/part entered in the number column is a constraint on the title.
 const separateVolume=/(?:分册|第[^()（）]{1,10}[册卷篇部]|第.+部分)/.test(code)&&!nameKey(title).includes(nameKey(code));
 if(separateVolume||pool.some(v=>normalize(v.code)!==normalize(r.code)||v.status!==r.status||v.inconsistent)||!r.status){
  return {status:'',candidates,sourceUrl:r.url,sourceName:source.name,reviewOnly:true,
   message:(fullCode(code)?'编号待核实':'缺少编号')+'，按名称查到候选，'+(separateVolume?'无法确认对应分册':'版本或状态不唯一')+'，请核对。'};
 }
 if(fullCode(code)&&!exact.length){
  return {status:'',byTitle:true,candidates:[candidates[0]],sourceUrl:r.url,sourceName:source.name,reviewOnly:true,
   message:'按名称查到其他编号，未能确认原编号。请核对编号和版本。'};
 }
 return {status:r.status,matchedCode:r.code,matchedName:r.name,sourceName:source.name,sourceUrl:r.url,
  validUntil:r.validUntil,byTitle:true,message:'按名称查到 '+r.code+' '+r.name+'，'+(r.status==='valid'?'现行':'已废止')+'。'};
}
async function titleLookup(code,name,dir,kind,signal,get,failures,titleRows){
 const title=name.replace(/[《》]/g,'').trim();
 const sources=dir?[dir]:[directories.national];
 if(kind==='housing')sources.push(building);
 sources.push(digital);
 let suggestion;
 for(const source of sources){
  if(signal?.aborted)break;
  try{
   const url=source===digital?digital.query(title):source===building?
    'https://ebook.chinabuilding.com.cn/zbooklib/search?SiteID=1&contentType=book&fieldType=Title&SearchKey='+encodeURIComponent(title):officialListUrl(title,source);
   const rows=await titleRows(url,html=>{
    const items=source.parse?source.parse(html):parseOfficialResults(html,source);
    if(source===directories.national)items.push(...parseOfficialResults(html,directories.industry));
    return items;
   });
   const picked=pickTitle(rows,code,title,source);
   if(!picked)continue;
   if(!picked.status){suggestion??=picked;continue;}
   if(suggestion&&!fullCode(code))return suggestion;
   const realCode=picked.matchedCode,realDir=directories[route(realCode)];
   const notice=noticeFor(realCode);
   if(notice)return {...notice,byTitle:true};
   if(realDir){
    const verified=await officialSearch(realCode,picked.matchedName,signal,get,realDir);
    if(verified)return {...verified,byTitle:true};
   }
   return picked;
  }catch(e){failures.push(source.name+'名称补查：'+e.message);}
 }
 return suggestion;
}
async function nameSearch(code,name,signal,fetchPage,titleRows){
 if(!name.trim())return {candidates:[],nameCheck:'未提供名称'};
 const clean=name.replace(/[《》]/g,'').trim(),found=new Map();
 const list=await titleRows('http://www.csres.com/s.jsp?keyword='+gbkQuery(clean)+'&pageNum=1',parseResults);
 for(const r of list)found.set(normalize(r.code),{...r,url:'http://www.csres.com/detail/'+r.id+'.html'});
 const candidates=[...found.values()].filter(r=>normalize(r.code)!==normalize(code)).map(r=>({...r,exactName:nameKey(r.name)===nameKey(clean)})).sort((a,b)=>Number(b.exactName)-Number(a.exactName));
 // A changed code is accepted only with an explicit replacement relationship, never by name alone.
 let verified;
 const inputYear=Number(normalize(code).match(/-(\d{4})$/)?.[1]||0);
 for(const c of candidates.filter(r=>fullCode(code)&&r.exactName&&Number(normalize(r.code).match(/-(\d{4})$/)?.[1]||9999)>=inputYear).slice(0,1)){
  const d=parseDetail(await fetchPage(c.url,signal));
  if(fullCode(d.code)&&normalize(d.code)===normalize(c.code)&&d.replaces.some(v=>normalize(v)===normalize(code))&&d.status==='valid'&&(!d.impDate||effective(d.impDate))){
   verified={status:'updated',newCode:d.code,newName:d.name||c.name,newPubDate:d.pubDate,newImpDate:d.impDate,newSourceUrl:c.url,sourceUrl:c.url,sourceName:'工标网',message:'名称补查核实完整替代关系。'};
  }
 }
 return {rows:list.map(r=>({...r,status:interpretStatus(r.statusText),url:'http://www.csres.com/detail/'+r.id+'.html'})),exactMatch:[...found.values()].find(r=>normalize(r.code)===normalize(code)),candidates:candidates.slice(0,15).map(c=>({code:c.code,name:c.name,sourceUrl:c.url,exactName:c.exactName})),nameCheck:'已按名称补查',verified};
}
async function resolveNameExact(match,code,signal,get){
 const parse=url=>url.includes('samr')?parseOfficialDetail:parseDetail;let url=match.url,d=parse(url)(await get(url,signal));if(normalize(d.code)!==normalize(code)||!d.status)return null;
 const r={status:d.status,matchedCode:d.code,matchedName:d.name,sourceUrl:url,sourceName:'工标网',message:'通过名称补查找到完整编号一致的规范',replacementChain:[]},seen=new Set([normalize(code)]);
 for(let i=0;i<6&&d.status==='obsolete';i++){
  const next=d.replacements?.length===1?d.replacements[0]:d.newCode?{code:d.newCode,url:'http://www.csres.com/detail/'+d.newId+'.html'}:null;if(!next||seen.has(normalize(next.code)))break;seen.add(normalize(next.code));const nd=parse(next.url)(await get(next.url,signal));if(normalize(nd.code)!==normalize(next.code))break;
  r.status='updated';r.newCode=nd.code;r.newName=nd.name;r.newPubDate=nd.pubDate;r.newImpDate=nd.impDate;r.newSourceUrl=next.url;r.replacementChain.push(nd.code);d=nd;
 }if(r.replacementChain.length)r.message+='；替代关系：'+[code,...r.replacementChain].join(' → ');return r;
}
function refusalReason(html){
 const body=String(html||'').replace(/<!--[\s\S]*?-->|<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'')
  .replace(/<input\b[^>]*type\s*=\s*["']?hidden\b[^>]*>/gi,'');
 const s=plain(body).replace(/\s/g,'');
 // A refusal may be rendered as the only dialog on an otherwise empty page.
 if(!s&&/<script\b[^>]*>\s*(?:window\.)?alert\s*\(\s*["'][^"']*(?:访问.{0,12}超出|访问受限|请求过于频繁|验证码)/i.test(html))
  return 'HTTP 200 访问限制页';
 if(/您无权访问|访问.{0,12}超(?:出|过).{0,8}(?:范围|限制|次数|上限)|访问(?:过于|太)频繁|请求过于频繁|访问受限|访问已(?:经)?超出/.test(s))
  return 'HTTP 200 访问限制页';
 if(/<title[^>]*>[^<]*(?:验证码|安全验证|人机验证)/i.test(body))return 'HTTP 200 验证页';
 // A login widget on a normal result page is not a challenge.
 if(/验证码|安全验证|人机验证/.test(s)||/<(?:input|img|iframe)\b[^>]*(?:captcha|verifycode)/i.test(body)){
  if(!parseResults(body).length&&!/标准编号[：:].*标准状态[：:]/.test(s))return 'HTTP 200 验证页';
 }
 return '';
}
const deniedPage=html=>!!refusalReason(html);
async function searchStandard(code,name,signal,fetchPage=requestPage,onProgress=()=>{},batch={}){
 code=String(code).normalize('NFKC').replace(/[∕／]/g,'/').replace(/[—–－]/g,'-').trim();
 name=String(name||'').trim();
 const kind=route(code),dir=directories[kind],failures=[],cache=new Map();
 let unavailable=false,connectionBlocked=false;
 let restrictedHere='',csRequests=0;
 const disabled=batch.disabled??=new Set();
 function restrict(reason){
  restrictedHere=reason;
  if(!batch.restricted)onProgress({phase:'restricted',message:code+' · 工标网'+reason+'，本轮不再访问。其他来源继续。'});
  batch.restricted=true;
 }
 async function get(url,s){
  const host=new URL(url).hostname,csres=isCsres(host);
  if(s?.aborted)throw Error('已停止或超时');
  if(csres&&(batch.restricted||unavailable))throw Error('本条已停止访问工标网');
  if(cache.has(url))return cache.get(url);
  const task=(async()=>{
   const source=[building,digital].find(p=>p.host===host);
   if(source&&disabled.has(host))throw Error('本批受限，已跳过');
   onProgress({phase:'search',message:(csres?'工标网':(source||[directories.national,directories.traffic].find(d=>d.host===host)||dir).name)+' · '+(url.includes('detail/')||url.includes('Detailed?')?'核对详情':'检索标准')});
   let html;
   try{if(csres)csRequests++;html=await fetchPage(url,s,0,onProgress);}
   catch(e){
    if(csres){
     unavailable=true;
     if(e.cooldown){csRequests--;restrict('仍在网站指定的等待期内，未请求');}
     if([403,429].includes(e.httpStatus||e.status))restrict('返回 HTTP '+(e.httpStatus||e.status));
    }else if(source&&[403,429].includes(e.httpStatus||e.status))disabled.add(host);
    if(/EACCES|EPERM/.test(e.code||e.message))connectionBlocked=true;
    throw e;
   }
   if(csres||source){
    const reason=refusalReason(html);
    if(reason){
     if(csres)restrict('返回 '+reason);
     else disabled.add(host);
     throw Error(reason);
    }
   }
   return html;
  })();
  cache.set(url,task);
  return task;
 }
 // Reuse parsed title hits for adjacent volumes. Never share a verdict across volumes,
 // retain raw pages in a run, or reuse a failure when the user starts a new run.
 async function titleRows(url,parse){
  const digest=require('node:crypto').createHash('sha256').update(url).digest('hex');
  const host=new URL(url).hostname;
  const memo=batch.titleRows??=new Map();
  const previous=memo.get(host);
  if(previous?.digest===digest)return previous.rows;
  const rows=parse(await get(url,signal));
  memo.set(host,{digest,rows});
  return rows;
 }
 const errorText=e=>/超时|ETIMEDOUT|timeout|abort/i.test([e.code,e.message].join(' '))?'连接超时':e.message;
 onProgress({phase:'start',message:'开始核查：'+code+' '+name});
 const hasCode=fullCode(code);
 let result=hasCode?noticeFor(code):null;
 if(hasCode){
  if(!result&&dir){
   try{result=await officialSearch(code,name,signal,get,dir);}
   catch(e){failures.push(dir.name+'：'+errorText(e));}
  }
  // Never let a secondary catalogue override a conflict in a ministry directory.
  const sources=kind==='housing'?[building,digital]:[digital];
  for(const source of sources){
   if(result||signal?.aborted)break;
   const url=source.query(code);
   try{
    result=catalogueResult(await get(url,signal),source,code);
    if(result?.checkFuture){
     const upcoming=await libraryReplacement({...result,status:'valid',reviewOnly:false},code,signal,get);
     if(upcoming.upcoming)result=upcoming;
    }
    if(result?.status==='obsolete'){
     const authority=dir||(normalize(code).startsWith('GB')?directories.national:directories.industry);
     result=await fillReplacement(result,code,[],authority,signal,get);
    }
    if(!result)failures.push(source.name+'未核实该版本');
   }catch(e){failures.push(source.name+'：'+errorText(e));}
  }
  if(!result&&!batch.restricted&&!signal?.aborted){
   try{result=await csresSearch(code,name,signal,get);}
   catch(e){if(!batch.restricted)failures.push('工标网：'+errorText(e));}
  }
 }
 const mismatch=()=>!!(name&&result?.matchedName&&nameKey(name)!==nameKey(result.matchedName));
 const needsTitle=!!(nameKey(name)&&!result?.status&&!(result?.reviewOnly&&result.matchedCode));
 if(needsTitle&&!signal?.aborted){
  onProgress({phase:'search',message:'按名称补查 · '+name});
  const picked=await titleLookup(code,name,dir,kind,signal,get,failures,titleRows);
  if(picked)result=picked;
 }
 const csObsolete=result?.status==='obsolete'&&!result.newCode&&result.sourceName==='工标网';
 if(!batch.restricted&&!unavailable&&!signal?.aborted&&
   (needsTitle&&!result?.status&&!result?.reviewOnly||csObsolete||mismatch()&&result.sourceName==='工标网')){
  try{
   const title=result?.matchedName||name;
   const names=await nameSearch(code,title,signal,get,titleRows);
   if(hasCode&&!result?.status&&names.exactMatch&&!result?.reviewOnly)result=await resolveNameExact(names.exactMatch,code,signal,get)||result;
   if((!result?.status||csObsolete)&&names.verified&&!(result?.reviewOnly&&result.matchedCode))
    result={...result,...names.verified,matchedCode:code,reviewOnly:false};
   if(!result?.status&&!result?.reviewOnly&&!result?.matchedCode){
    const picked=pickTitle(names.rows||[],code,title,{name:'工标网'});
    if(picked)result=picked;
   }
   result=result||{};
   if(!result.candidates?.length)result.candidates=names.candidates;
   result.nameCheck=names.nameCheck;
  }catch(e){if(!batch.restricted)failures.push('名称补查：'+errorText(e));}
 }
 result=result||{};
 result.status=result.status||'';
 if(!result.status&&!result.reviewOnly){
  if(!hasCode)failures.unshift(nameKey(name)?'缺少编号，按名称未能唯一核实，请补充完整编号。':'缺少编号和可查询的标准名称。');
  else if(needsTitle&&!result.matchedCode&&!batch.restricted&&!unavailable&&!signal?.aborted&&
   !failures.some(v=>v.includes('：')))failures.unshift('编号错误，按名称补查仍未找到对应标准，请核对编号。');
 }
 if(result.status==='obsolete'&&!result.newCode&&!signal?.aborted){
  result=await libraryReplacement(result,result.matchedCode||code,signal,get);
 }
 // An explicit old → new link may give only the number. Resolve the new title
 // by that exact number, not by copying the old edition's title.
 if(result.status==='updated'&&fullCode(result.newCode)&&!result.newName&&!signal?.aborted){
  for(const source of [directories[route(result.newCode)],digital].filter(Boolean)){
   try{
    const rows=source===digital?digital.parse(await get(digital.query(result.newCode),signal)):
     parseOfficialResults(await get(officialListUrl(result.newCode,source),signal),source);
    const exact=rows.filter(r=>normalize(r.code)===normalize(result.newCode)&&r.name);
    if(exact.length&&new Set(exact.map(r=>nameKey(r.name))).size===1){
     result.newName=exact[0].name;result.newSourceUrl=exact[0].url;break;
    }
   }catch{ /* Keep the verified number if metadata is unavailable. */ }
  }
 }
 if(['obsolete','updated'].includes(result.status)&&(!result.newCode||!result.newName)){
  result.message+='；未核实完整替代信息，请核对新版编号及名称。';
 }
 if(result.status==='valid'){
  const future=notices.find(n=>normalize(n.code)===normalize(result.matchedCode||code)&&!effective(n.newImpDate));
  if(future&&(!future.newPubDate||effective(future.newPubDate))){
   result=publishedEdition(result,{code:future.newCode,name:future.newName,pubDate:future.newPubDate,impDate:future.newImpDate},future.sourceUrl);
  }
 }
 result.csRequests=csRequests;
 result.sourceRestricted=!!restrictedHere||!!(batch.restricted&&!result.status&&!result.reviewOnly);
 const clause=clauseNotices.get(normalize(result.matchedCode||code));
 if(clause&&effective('2022-04-01')){
  result.clauseNote='第 '+clause+' 条自 2022-04-01 废止，仅涉及条文。';
  result.clauseUrl='https://www.mohurd.gov.cn/gongkai/zc/wjk/art/2021/art_17339_762454.html';
 }
 if(restrictedHere&&result.status)result.message+='；工标网'+restrictedHere+'，保留已核实结论。';
 result.connectionBlocked=connectionBlocked;
 if(!result.status){
  if(result.reviewOnly)failures.unshift(result.message);
  else if(batch.restricted)failures.unshift('工标网受限，待补查（'+(restrictedHere||'本批已停用，本条未请求工标网')+'）');
  if(signal?.aborted)failures.push('已停止或查询超时');
  if(!result.reviewOnly&&result.matchedCode)failures.push('编号已匹配，状态待核实。');
  result.message=[...new Set(failures)].join('；')||'未取得与完整编号一致的明确状态，待核实。';
  if(!result.sourceUrl&&kind==='housing'){
   result.sourceName='住建部标准公告（手动复核）';
   result.sourceUrl='https://www.mohurd.gov.cn/gongkai/fdzdgknr/bzgg/index.html';
  }else result.sourceName=result.sourceName||(result.sourceUrl?'工标网':dir?.name||'');
  result.attemptedAt=new Date().toISOString();
 }else{
  result.verifiedAt=new Date().toISOString();
  result.nameMismatch=mismatch();
  result.nameCheck=result.nameMismatch?'台账名称不一致':!result.matchedName?'原名称待核对':name?'名称一致':'未提供名称';
 }
 onProgress({phase:'complete',message:code+' · '+(result.message||'待核实')});
 return result;
}
module.exports={searchStandard,parseResults,parseDetail,parseOfficialResults,parseOfficialDetail,normalize,interpretStatus,requestPage,deniedPage,decodePage,route};
