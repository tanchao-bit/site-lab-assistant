'use strict';
const https=require('node:https'),http=require('node:http');
const network=require('./network.cjs');
const normalize=code=>String(code||'').toUpperCase().replace(/[\s《》]/g,'').replace(/[∕／]/g,'/').replace(/：/g,':').replace(/[—–－]/g,'-').replace(/-(\d{2})$/,(_,y)=>'-'+(Number(y)>=30?'19':'20')+y);
function plain(s){return String(s||'').replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&#x([a-f\d]+);/gi,(_,v)=>{const n=parseInt(v,16);return n<=0x10ffff?String.fromCodePoint(n):'';}).replace(/&#(\d+);/g,(_,v)=>+v<=0x10ffff?String.fromCodePoint(+v):'').replace(/\s+/g,' ').trim();}
function requestDirect(url,signal,redirects=0){
 const u=new URL(url);if(!['www.csres.com','csres.com','std.samr.gov.cn'].includes(u.hostname)||u.port||u.username||u.password||!['http:','https:'].includes(u.protocol)||(u.hostname==='std.samr.gov.cn'&&u.protocol!=='https:'))throw Error('不允许的查询来源地址');
 return new Promise((resolve,reject)=>{
  const req=(u.protocol==='https:'?https:http).get(u,{agent:network.agentFor(u),signal,timeout:10000,headers:{'User-Agent':'Mozilla/5.0','Accept':'text/html','Accept-Encoding':'identity','Accept-Language':'zh-CN,zh;q=0.9'}},res=>{
   if(res.statusCode>=300&&res.statusCode<400&&res.headers.location){res.resume();if(redirects>=3)return reject(Error('查询来源重定向过多'));try{resolve(requestDirect(new URL(res.headers.location,u).href,signal,redirects+1));}catch(e){reject(e);}return;}
   if(res.statusCode!==200){res.resume();return reject(Object.assign(Error('查询来源返回 '+res.statusCode),{httpStatus:res.statusCode}));}
   const chunks=[];let length=0;res.on('data',b=>{length+=b.length;if(length>2*1024*1024){req.destroy(Error('查询来源响应过大'));return;}chunks.push(b);});
   res.on('end',()=>{const b=Buffer.concat(chunks);const hint=String(res.headers['content-type']||'')+' '+b.subarray(0,4096).toString('ascii');const encoding=/charset\s*=\s*["']?utf-?8/i.test(hint)?'utf-8':'gb18030';try{resolve(new TextDecoder(encoding).decode(b));}catch(e){reject(e);}});res.on('error',reject);
  });req.on('timeout',()=>req.destroy(Error('查询来源连接超时')));req.on('error',reject);
 });
}
async function requestPage(url,signal,redirects=0,progress=()=>{}){
 try{return await requestDirect(url,signal,redirects);}catch(error){
  // Browser fallback is for transport failures only, never a denial, quota page or CAPTCHA.
  if(signal?.aborted||!new URL(url).hostname.endsWith('csres.com')||!([502,503,504].includes(error.httpStatus)||/(?:ECONN|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|超时)/.test(error.code||error.message)))throw error;
  progress({phase:'warning',message:'工标网直连失败，尝试本机浏览器正常访问（不绕过网站访问限制）'});
  const helper=require('node:fs').existsSync(require('node:path').join(__dirname,'browser-fetch.cjs'))?'./browser-fetch.cjs':'./norm-browser-fetch.cjs';
  return require(helper).browserPage(url,signal);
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
 const m=replacementSection.match(/被\s*([^<>;；]{0,40})<a\b[^>]*href\s*=\s*["']?\/detail\/(\d+)\.html["']?[^>]*>([\s\S]*?)<\/a>\s*代替/i);
 const previous=plain(replacementSection).replace(/被.*?代替/g,'').match(/[A-Z]+(?:\/[A-Z]+)*\s*[A-Z]?\s*\d+(?:\.\d+)*-\d{2,4}/g)||[];
 return {code,name,replaces:previous,status:interpretStatus(detailField(html,'标准状态')),pubDate:detailField(html,'发布日期').match(/\d{4}-\d{2}-\d{2}/)?.[0]||'',impDate:detailField(html,'实施日期').match(/\d{4}-\d{2}-\d{2}/)?.[0]||'',newCode:m?plain(m[1]+' '+m[3]):'',newId:m?.[2]||''};
}
function interpretStatus(s){if(/未实施|即将|部分/.test(s))return 'other';if(/作废|废止/.test(s))return 'obsolete';if(/现行/.test(s))return 'valid';return '';}
function parseOfficialResults(html){
 const list=[];for(const m of html.matchAll(/<a\b[^>]*\btid="BV_GB"[^>]*\bpid="([A-F\d]+)"[^>]*>([\s\S]*?)<\/a>/gi)){
  const code=plain(m[2].match(/<span\b[^>]*class="en-code"[^>]*>([\s\S]*?)<\/span>/i)?.[1]||'');if(code)list.push({code,name:plain(m[2]).replace(code,'').trim(),url:'https://std.samr.gov.cn/gb/search/gbDetailed?id='+m[1]});
 }return list;
}
function parseOfficialDetail(html){
 const field=label=>plain(html.match(new RegExp('<dt\\b[^>]*>\\s*'+label+'\\s*<\\/dt>\\s*<dd\\b[^>]*>([\\s\\S]*?)<\\/dd>','i'))?.[1]||'');
 const current=html.split('当前标准')[1]?.split('基础信息')[0]||'';
 const replacementsPart=current.split('被以下标准替代')[1]||'';
 const replacements=[...replacementsPart.matchAll(/<a\b[^>]*href="(https:\/\/std\.samr\.gov\.cn\/gb\/search\/gbDetailed\?[^"<>]+)"[^>]*>([\s\S]*?)<\/a>/gi)].map(m=>({url:m[1].replace(/&amp;/g,'&'),code:plain(m[2])})).filter(d=>/^GB(?:\/T)?\s*[\d.]+-\d{4}$/.test(d.code));
 return {code:field('标准号'),name:plain(html.match(/<div class="page-header"[^>]*>\s*<h4[^>]*>([\s\S]*?)<\/h4>/i)?.[1]||''),status:interpretStatus(html.match(/var\s+STATE\s*=\s*['"]([^'"]+)['"]/)?.[1]||plain(current.split('被以下标准替代')[0])),pubDate:field('发布日期').match(/\d{4}-\d{2}-\d{2}/)?.[0]||'',impDate:field('实施日期').match(/\d{4}-\d{2}-\d{2}/)?.[0]||'',replacements};
}
async function officialSearch(code,signal,fetchPage){
 const number=normalize(code).match(/\d+(?:\.\d+)*/)?.[0];const queries=[code,number].filter((v,i,a)=>v&&a.indexOf(v)===i);let match;
 for(const q of queries){if(signal?.aborted)break;const list=parseOfficialResults(await fetchPage('https://std.samr.gov.cn/search/stdPage?q='+encodeURIComponent(q),signal));match=list.find(r=>normalize(r.code)===normalize(code));if(match)break;}
 if(!match)return null;
 const first=parseOfficialDetail(await fetchPage(match.url,signal));if(normalize(first.code)!==normalize(code)||!first.status)return null;
 const result={status:first.status,matchedCode:first.code,matchedName:first.name,sourceUrl:match.url,sourceName:'全国标准信息公共服务平台',message:first.status==='valid'?'官方平台：现行':first.status==='obsolete'?'官方平台：废止':'官方平台：其他状态',newCode:'',newName:'',newPubDate:'',newImpDate:'',replacementChain:[]};
 let detail=first;const seen=new Set([normalize(code)]);
 for(let i=0;i<6&&detail.status==='obsolete'&&detail.replacements.length===1;i++){
  const next=detail.replacements[0];if(seen.has(normalize(next.code)))break;seen.add(normalize(next.code));
  result.replacementChain.push(next.code);result.status='updated';result.newCode=next.code;result.newName='';result.newPubDate='';result.newImpDate='';result.newSourceUrl=next.url;
  try{detail=parseOfficialDetail(await fetchPage(next.url,signal));if(normalize(detail.code)!==normalize(next.code))break;result.newName=detail.name;result.newPubDate=detail.pubDate;result.newImpDate=detail.impDate;}catch{break;}
 }
 if(detail.replacements.length>1&&detail.status==='obsolete'){result.status='updated';result.newInfo=detail.replacements.map(d=>d.code).join('；');result.message+='，有多个替代标准，请核对各自适用范围。';}
 if(result.replacementChain.length)result.message+='；替代关系：'+[code,...result.replacementChain].join(' → ');
 return result;
}
async function csresSearch(code,name,signal,fetchPage){
 // csres currently serves this public search over HTTP, not HTTPS.
 const number=normalize(code).match(/\d+(?:\.\d+)*/)?.[0],queries=[code,code.replace(/：/g,':'),code.replace(/\/T/ig,' T'),code.replace(/\/T/i,' '),code.replace(/-\d{2,4}$/,''),number,code.replace(/\/T/i,' ').replace(/-\d{2,4}$/,'')].filter((v,i,a)=>v&&a.indexOf(v)===i);
 let match;const found=new Map();
 for(const q of queries){
  for(let page=1;page<=3;page++){
   if(signal?.aborted)throw Error('查询停止');const html=await fetchPage('http://www.csres.com/s.jsp?keyword='+gbkQuery(q)+'&pageNum='+page,signal),list=parseResults(html);
   for(const r of list)found.set(r.id,r);match=list.find(r=>normalize(r.code)===normalize(code));if(match||list.length<20)break;
  }if(match)break;
 }
 const searchUrl='http://www.csres.com/s.jsp?keyword='+encodeURIComponent(number||code)+'&pageNum=1';
 if(!match)return {status:'',sourceUrl:searchUrl,message:'未找到完整编号一致的标准，请核对原编号或手动核查。',candidates:[...found.values()].slice(0,12).map(r=>({code:r.code,name:r.name}))};
 let status=interpretStatus(match.statusText);const sourceUrl='http://www.csres.com/detail/'+match.id+'.html';
 const result={status,matchedCode:match.code,matchedName:match.name,sourceUrl,sourceName:'工标网',message:'工标网：'+match.statusText,newCode:'',newName:'',newPubDate:'',newImpDate:'',replacementChain:[]};
 const seen=new Set([normalize(code)]);let detailUrl=sourceUrl,current=match;
 if(status==='obsolete')for(let depth=0;depth<6;depth++){
  let d;try{d=parseDetail(await fetchPage(detailUrl,signal));}catch{result.message+='；详情未取得，替代情况待核实。';break;}
  if(!d.newCode||seen.has(normalize(d.newCode)))break;seen.add(normalize(d.newCode));
  const nextUrl='http://www.csres.com/detail/'+d.newId+'.html';result.status='updated';result.newCode=d.newCode;result.newName='';result.newPubDate='';result.newImpDate='';result.newSourceUrl=nextUrl;result.replacementChain.push(d.newCode);
  try{const next=parseDetail(await fetchPage(nextUrl,signal));const listed=[...found.values()].find(r=>normalize(r.code)===normalize(d.newCode));if(!next.code||normalize(next.code)===normalize(d.newCode)){result.newName=next.name||listed?.name||'';result.newPubDate=next.pubDate;result.newImpDate=next.impDate;}if(next.status!=='obsolete'||!next.newCode)break;detailUrl=nextUrl;current=listed||next;}catch{break;}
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
async function nameSearch(code,name,signal,fetchPage){
 if(!name.trim())return {candidates:[],nameCheck:'未提供名称'};
 const clean=name.replace(/[《》]/g,'').trim(),found=new Map();let completed=false;
 // Name lookup is performed even when the identifier matched; prefix fallbacks improve recall.
 const queries=[clean,...[20,15,10,8].filter(n=>clean.length>n).map(n=>clean.slice(0,n))];
 for(const q of [...new Set(queries)]){
  if(signal?.aborted)break;
  try{for(let page=1;page<=3;page++){
   const list=parseResults(await fetchPage('http://www.csres.com/s.jsp?keyword='+gbkQuery(q)+'&pageNum='+page,signal));completed=true;
   for(const r of list){const key=normalize(r.code);if(!found.has(key))found.set(key,{...r,url:'http://www.csres.com/detail/'+r.id+'.html'});}
   if(list.length<20)break;
  }}catch{}
  if([...found.values()].some(r=>nameKey(r.name)===nameKey(clean)))break;
 }
 if(/^GB/i.test(code)&&![...found.values()].some(r=>nameKey(r.name)===nameKey(clean)))try{
  for(const r of parseOfficialResults(await fetchPage('https://std.samr.gov.cn/search/stdPage?q='+encodeURIComponent(clean),signal)))found.set(normalize(r.code),r);
  completed=true;
 }catch{}
 const candidates=[...found.values()].filter(r=>normalize(r.code)!==normalize(code)).map(r=>({...r,exactName:nameKey(r.name)===nameKey(clean)})).sort((a,b)=>Number(b.exactName)-Number(a.exactName));
 // A changed code is accepted only with an explicit replacement relationship, never by name alone.
 let verified;
 const inputYear=Number(normalize(code).match(/-(\d{4})$/)?.[1]||0);
 for(const c of candidates.filter(r=>r.exactName&&Number(normalize(r.code).match(/-(\d{4})$/)?.[1]||9999)>=inputYear).slice(0,6)){
  try{const html=await fetchPage(c.url,signal),official=c.url.includes('std.samr.gov.cn');const d=official?parseOfficialDetail(html):parseDetail(html);
   const prior=official?plain(html.match(/<dt[^>]*>\s*全部代替标准\s*<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/i)?.[1]||''):(d.replaces||[]).join(';');
   const codes=prior.match(/[A-Z]+(?:\/T)?\s*[A-Z]?\s*\d+(?:\.\d+)*-\d{4}/g)||[];
   if(codes.some(v=>normalize(v)===normalize(code))&&['valid','other'].includes(d.status)){verified={status:'updated',newCode:d.code||c.code,newName:d.name||c.name,newPubDate:d.pubDate,newImpDate:d.impDate,newSourceUrl:c.url,sourceUrl:c.url,sourceName:official?'全国标准信息公共服务平台':'工标网',message:'名称补查找到不同编号，已核对其明确的全部替代关系。'};break;}
  }catch{}
 }
 return {exactMatch:[...found.values()].find(r=>normalize(r.code)===normalize(code)),candidates:candidates.slice(0,15).map(c=>({code:c.code,name:c.name,sourceUrl:c.url,exactName:c.exactName})),nameCheck:completed?'已按名称补查':'名称补查未完成',verified};
}
async function resolveNameExact(match,code,signal,get){
 const parse=url=>url.includes('samr')?parseOfficialDetail:parseDetail;let url=match.url,d=parse(url)(await get(url,signal));if(normalize(d.code)!==normalize(code)||!d.status)return null;
 const r={status:d.status,matchedCode:d.code,matchedName:d.name,sourceUrl:url,message:'通过名称补查找到完整编号一致的规范',replacementChain:[]},seen=new Set([normalize(code)]);
 for(let i=0;i<6&&d.status==='obsolete';i++){
  const next=d.replacements?.length===1?d.replacements[0]:d.newCode?{code:d.newCode,url:'http://www.csres.com/detail/'+d.newId+'.html'}:null;if(!next||seen.has(normalize(next.code)))break;seen.add(normalize(next.code));const nd=parse(next.url)(await get(next.url,signal));if(normalize(nd.code)!==normalize(next.code))break;
  r.status='updated';r.newCode=nd.code;r.newName=nd.name;r.newPubDate=nd.pubDate;r.newImpDate=nd.impDate;r.newSourceUrl=next.url;r.replacementChain.push(nd.code);d=nd;
 }if(r.replacementChain.length)r.message+='；替代关系：'+[code,...r.replacementChain].join(' → ');return r;
}
async function searchStandard(code,name,signal,fetchPage=requestPage,onProgress=()=>{}){
 code=String(code).replace(/[∕／]/g,'/').replace(/[—–－]/g,'-').trim();name=String(name||'');
 let restricted=false,connectionBlocked=false,csresUnavailable=false;
 const paused=r=>({...r,status:r?.status||'',sourceRestricted:restricted,connectionBlocked,nameCheck:'名称补查未完成',message:[r?.message,connectionBlocked?'查询后台的联网权限被系统拒绝（EACCES/EPERM），并非规范未收录。请关闭旧查询后台，再从软件文件夹重新启动；本次已暂停，保留进度。':'工标网提示访问超出允许范围，本次已暂停。请按工标网提示恢复合法访问后，再补查本份未完成项。'].filter(Boolean).join('；')});
 const cache=new Map(),get=(url,s)=>{if(restricted||connectionBlocked)return Promise.reject(Error('联网访问受限，已停止后续请求'));if(!cache.has(url)){
  const u=new URL(url);if(csresUnavailable&&u.hostname.includes('csres'))return Promise.reject(Error('本次查询中工标网连接失败，停止重复请求；可稍后补查'));const raw=u.search.match(/[?&](?:q|keyword)=([^&]*)/)?.[1];let query='';if(raw)try{query=decodeURIComponent(raw);}catch{query=new TextDecoder('gb18030').decode(Uint8Array.from((raw.match(/%[a-f\d]{2}|./gi)||[]).map(c=>c[0]==='%'?parseInt(c.slice(1),16):c.charCodeAt(0))));}
  onProgress({phase:raw?'search':'detail',message:(u.hostname.includes('samr')?'官方平台':'工标网')+'：'+(raw?'检索“'+query+'”'+(u.searchParams.get('pageNum')?'，第'+u.searchParams.get('pageNum')+'页':''):'核对标准详情与替代关系')});
  cache.set(url,fetchPage(url,s,0,onProgress).then(html=>{
   if(u.hostname.includes('csres')&&/您无权访问|访问已经超出|访问已超出|访问过于频繁|请输入验证码/.test(plain(html))){restricted=true;onProgress({phase:'warning',message:'工标网访问受限：已暂停，不将限制页面当作“未查到”'});throw Error('工标网访问受限');}
   const count=raw?(u.hostname.includes('samr')?parseOfficialResults(html):parseResults(html)).length:0;onProgress({phase:'received',message:raw?'取得 '+count+' 条候选，核对完整编号、名称及分部分号':'已取得详情，核对状态、日期和替代关系'});return html;},e=>{if(u.hostname.includes('csres')&&[403,429].includes(e.httpStatus))restricted=true;if(u.hostname.includes('csres')&&/(?:ECONN|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|超时)/.test(e.code||e.message))csresUnavailable=true;if(/EACCES|EPERM/.test(e.code||e.message))connectionBlocked=true;onProgress({phase:'warning',message:'本次请求未取得结果：'+e.message+(connectionBlocked?'；后台联网权限被拒绝，暂停查询':'；尝试其他检索方式')});throw e;}));
 }return cache.get(url);},failures=[];
 onProgress({phase:'start',message:'开始核查：'+code+' '+name});
 let result;
 try{result=await csresSearch(code,name,signal,get);}catch(e){failures.push('工标网：'+e.message);}
 if(restricted||connectionBlocked)return paused(result);
 if(/^GB(?:\/T)?\s*\d/i.test(code)&&(!result?.status||result.status==='obsolete'))try{onProgress({phase:'search',message:'工标网结果未明，转官方平台补充核对'});result=await officialSearch(code,signal,get)||result;}catch(e){failures.push('官方平台：'+e.message);}
 result=result||{status:'',sourceUrl:'http://www.csres.com/s.jsp?keyword='+encodeURIComponent(code),message:signal?.aborted?'查询停止或超时，未判定。':failures.join('；')};
 const names=await nameSearch(code,name,signal,get);if(restricted||connectionBlocked)return paused(result);
 if(!result.status&&names.exactMatch)try{result=await resolveNameExact(names.exactMatch,code,signal,get)||result;}catch{}
 if(names.verified&&result.status!=='updated')result={...result,...names.verified};
 if(!result.status){
  const identity=c=>normalize(c).replace(/^GB\/T/,'GB').replace(/^T\/CECS/,'CECS');
  const correction=names.candidates.filter(c=>c.exactName&&identity(c.code)===identity(code));
  if(correction.length===1){const c=correction[0];try{const html=await get(c.sourceUrl,signal),d=c.sourceUrl.includes('samr')?parseOfficialDetail(html):parseDetail(html);if(d.status==='valid'){result={...result,status:'other',newCode:d.code||c.code,newName:d.name||c.name,newPubDate:d.pubDate,newImpDate:d.impDate,newSourceUrl:c.sourceUrl,sourceUrl:c.sourceUrl,message:'名称、分部分号和年份一致，查到的规范现行有效；台账编号写法需核对更正为 '+c.code+'（不将原填写编号判为废止）'};}}catch{}}
 }
 if(restricted||connectionBlocked)return paused(result);
 if(result.matchedName&&name.trim()&&nameKey(result.matchedName)!==nameKey(name)){
  result.nameMismatch=true;result.message+='；台账名称与该编号对应名称不一致，来源名称为“'+result.matchedName+'”，请核对';
  if(result.status==='valid'){result.status='other';result.newCode=result.matchedCode||code;result.newName=result.matchedName;}
 }
 if(/^\d{10,13}$/.test(code.replace(/-/g,''))&&result.status==='valid'){result.status='other';result.message+='；本条为ISBN图书，书籍收录状态不等于标准现行状态，请核对版次';}
 result.candidates=names.candidates;result.nameCheck=names.nameCheck;result.message+='；'+names.nameCheck;
 if(!result.status&&names.candidates.length)result.message+='，找到名称候选，但无可靠替代关系，请人工核对。';
 onProgress({phase:'complete',message:(result.status==='valid'?'现行有效':result.status==='updated'?'已有替代标准 '+(result.newCode||result.newInfo):result.status==='obsolete'?'已废止':result.status==='other'?'其他状态':'待核实')+'；'+result.message});
 return result;
}
module.exports={searchStandard,parseResults,parseDetail,parseOfficialResults,parseOfficialDetail,normalize,interpretStatus,requestPage};
