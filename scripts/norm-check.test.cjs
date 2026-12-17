'use strict';
// Run with node --test scripts/norm-check.test.cjs. All upstream pages are local fixtures.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {searchStandard,parseDetail,interpretStatus,route,normalize}=require('../service/search.cjs');
const {createApp}=require('../service/server.cjs');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const cs=(code,name,status='现行')=>'<table><tr onclick="mClk(1)"><td>'+code+'</td><td>'+name+'</td><td></td><td></td><td>'+status+'</td></tr></table>';
const official=(code,name,status='现行',type='GB')=>'<tr><td><a href="#" tid="BV_'+type+'" pid="ADA12"><span class="en-code">'+code+'</span>&nbsp;'+name+'</a></td><td><span class="s-status label label-success">'+status+'</span></td></tr>';
const detail=(code,name,status,more='')=>'<div class="page-header"><h4>'+name+'</h4></div><dt>标准号</dt><dd>'+code+'</dd><script>var STATE="'+status+'";</script>'+more;
const isCs=url=>url.includes('csres.com');
const isCatalogue=url=>/chinabuilding\.com\.cn|ndls\.org\.cn/.test(new URL(url).hostname);
const lookup=(code,name,get,batch={})=>searchStandard(code,name,null,get,()=>{},batch);

test('两本工程建设国标，每本只发一次工标网搜索',async()=>{
 for(const [code,name] of [['GB 50202-2018','建筑地基基础工程施工质量验收标准'],['GB 50204-2015','混凝土结构工程施工质量验收规范']]){
  const hits=[];
  const r=await lookup(code,name,async url=>{if(!isCs(url))return '';hits.push(url);return cs(code,name);});
  assert.equal(r.status,'valid');assert.equal(hits.length,1);assert.match(hits[0],/csres\.com\/s\.jsp/);
  assert.ok(r.verifiedAt);assert.equal(r.nameMismatch,false);
 }
});
test('分部分号、年份及推荐性代号保持独立',()=>{
 assert.notEqual(normalize('GB 1.1-2020'),normalize('GB 1.2-2020'));
 assert.notEqual(normalize('GB/T 1.1-2020'),normalize('GB 1.1-2020'));
 assert.notEqual(normalize('JTG F80/1-2017'),normalize('JTG F80/1-2004'));
 assert.equal(route('JGJ 52-2006'),'housing');assert.equal(route('GB/T 50266-2013'),'housing');
 assert.equal(route('GB/T 14685-2022'),'national');assert.equal(route('JTG/T 3650-2020'),'traffic');
});
test('完整公告仅确认旧版被替代，新版仍需独立核实',async()=>{
 const hits=[],get=async url=>{hits.push(url);return '';};
 for(const [code,newCode] of [['JTG E42-2005','JTG 3432-2024'],['GB/T 50082-2009','GB/T 50082-2024']]){
  const r=await lookup(code,'',get);
  assert.equal(r.status,'updated');assert.equal(r.newCode,newCode);assert.match(r.sourceUrl,/\.gov\.cn\//);
 }
 assert.equal(hits.length,0);
 const result=await lookup('JTG 3432-2024','公路工程集料试验规程',async url=>{
  hits.push(url);return official('JTG 3432-2024','公路工程集料试验规程','现行','HB');
 });
 assert.equal(result.status,'valid');assert.equal(hits.length,2);assert.match(hits[0],/jtst\.mot\.gov\.cn/);
});
test('交通标准改号需详情明确全部代替，不以同名推断',async()=>{
 for(const prior of ['JTG A01-2002','JTG A01-2001','']){
  const hits=[];
  const r=await lookup('JTG A01-2002','公路工程标准体系',async url=>{
   hits.push(url);if(isCs(url))return '';
   if(url.includes('Detailed'))return detail('JTG 1001-2017','公路工程标准体系','现行','<dt>实施日期</dt><dd>2018-01-01</dd><dt>全部代替标准</dt><dd>'+prior+'</dd>');
   return official('JTG 1001-2017','公路工程标准体系','现行','HB');
  });
  const exact=prior==='JTG A01-2002';
  assert.equal(r.status,exact?'updated':'');assert.equal(hits.filter(isCs).length,0);
 }
});
test('403、429、验证码和 HTTP 200 拒绝页只关闭工标网，其他来源继续',async()=>{
 for(const refusal of [403,429,'<p>访问超出允许范围</p>','您访问已经超出允许范围','<input name="captcha">','请输入验证码']){
  let count=0;
  const batch={};
  const get=async url=>{
   if(!isCs(url))return official('GB/T 14684-2022','建设用砂');
   count++;if(typeof refusal==='number')throw Object.assign(Error('HTTP '+refusal),{httpStatus:refusal});return refusal;
  };
  const a=await lookup('GB/T 50266-2013','工程岩体试验方法标准',get,batch);
  const b=await lookup('JGJ 52-2006','试验方法',get,batch);
  const c=await lookup('GB/T 14684-2022','建设用砂',get,batch);
  assert.equal(a.status,'');assert.match(b.message,/工标网受限，待补查/);
  assert.equal(c.status,'valid');assert.equal(count,1);
 }
});
test('旧发布公告、部分条文废止、无结果、来源超时均不作整本结论',async()=>{
 for(const x of ['部分条文废止','第十二条废止','即将实施','尚未实施','局部修订','部分代替'])assert.equal(interpretStatus(x),'');
 const d=parseDetail('<tr><td>替代情况：部分被<a href="/detail/234.html">GB 1234-2025</a>代替</td></tr>');
 assert.equal(d.newCode,'');
 for(const sample of ['现发布《标准》（GB/T 50266-2013），自2013年起实施。','现行工程建设标准相关强制性条文同时废止',cs('GB/T 50266-2013','标准','部分条文废止'),'',null]){
  let count=0;
  const r=await lookup('GB/T 50266-2013','标准',async url=>{if(!isCs(url))return '';count++;if(sample===null)throw Error('连接超时');return sample;});
  assert.equal(r.status,'');assert.equal(r.verifiedAt,undefined);assert.doesNotMatch(r.message,/查无此规范/);
  if(sample===null){assert.equal(count,1);assert.match(r.message,/超时/);}
 }
});
test('官方目录明确标记部分废止、版本不符均不可直接采用',async()=>{
 for(const sample of [official('GB/T 12.1-2020','示例','部分条文废止'),official('GB/T 12.2-2020','示例'),official('GB/T 12.1-2019','示例')]){
  const r=await lookup('GB/T 12.1-2020','示例',async url=>isCs(url)?'':sample);
  assert.equal(r.status,'');
 }
});
test('可明确判定废止时，详情被拦不抹掉已证实状态',async()=>{
 let count=0;
 const r=await lookup('JGJ 52-2006','样例',async url=>!isCs(url)?'':++count===1?cs('JGJ 52-2006','样例','废止'):'访问超出允许范围');
 assert.equal(r.status,'obsolete');assert.equal(r.sourceRestricted,true);assert.equal(count,2);
});

// Real frontend functions and NDJSON server with a minimal document adapter.
async function workstation(t,get,workbook=false){
 const api=createApp({fetchPage:get});
 await new Promise(ok=>api.listen(0,'127.0.0.1',ok));
 t.after(()=>api.close());
 const origin='http://127.0.0.1:'+api.address().port;
 const nodes={},saved=new Map(),element=()=>({value:'',style:{},children:[],addEventListener(){},classList:{toggle(){}},append(){},querySelector(){return null;},close(){},showModal(){}});
 const ctx=vm.createContext({navigator:{},location:{origin,protocol:'http:'},document:{getElementById:id=>nodes[id]??=element(),querySelectorAll:()=>[],createElement:element,addEventListener(){}},
  localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},sessionStorage:{getItem:()=>''},addEventListener(){},confirm:()=>true,
  setTimeout,clearTimeout,URL,Blob,TextEncoder,TextDecoder,AbortController,crypto:globalThis.crypto,fetch,console});
 ctx.window=ctx;
 const run=js=>vm.runInContext(js,ctx);
 const assets=path.join(__dirname,'../app/modules/2、规范批量查新/规范查新系统/assets');
 if(workbook){
  ctx.XLSX=require(path.join(assets,'xlsx.full.min.js'));
  run(fs.readFileSync(path.join(assets,'export.js'),'utf8'));
 }
 run(fs.readFileSync(path.join(assets,'app.js'),'utf8'));
 return run;
}
test('100 行台账，第 8 项拒绝，后 92 行继续；重载后只补 2 行',async t=>{
 let recovered=false;
 const log=[],extras=[];
 const run=await workstation(t,async url=>{
  if(isCatalogue(url))return '';
  const q=new URL(url).searchParams.get(isCs(url)?'keyword':'q');
  if(!q||q==='样本'){extras.push(url);return '';}
  log.push(q);
  if(isCs(url)&&!recovered&&q==='GB/T 50266-2013')return '<p>访问超出允许范围</p>';
  return isCs(url)?cs(q,'样本'):official(q,'样本');
 });
 await run("state.ledger=Array.from({length:100},(_,i)=>({id:'row'+i,code:i===7?'GB/T 50266-2013':i<7||i===9?'JGJ '+(100+i)+'-2020':'GB/T '+(1000+i)+'-2022',name:'样本'}));startAutoCheck()");
 assert.equal(run('state.session.filter(d=>!!d.status).length'),98);
 assert.match(run('state.session[7].message'),/返回 HTTP 200/);
 assert.match(run('state.session[9].message'),/本条未请求工标网/);
 assert.equal(run('state.session[8].sourceRestricted'),false);
 assert.match(run("$('queryProgress').textContent"),/工标网请求 8 次/);
 assert.equal(run('state.session[8].status'),'valid');assert.match(run('state.session[9].message'),/受限/);
 assert.equal(extras.filter(isCs).length,0);
 assert.equal(log.length,99);assert.equal(log.slice(8).filter(k=>k.startsWith('JGJ')).length,0);
 assert.equal(run('state.batches.length'),1);
 recovered=true;log.length=0;
 await run('state=load();retryUnknown()');
 assert.deepEqual(log,['GB/T 50266-2013','JGJ 109-2020']);
 assert.equal(run('state.session.filter(d=>!!d.status).length'),100);
 assert.equal(run('state.batches.length'),1);assert.equal(run('state.batches[0].rows.length'),100);
 log.length=0;await run('startAutoCheck()');
 assert.equal(log.length,0);assert.equal(run('state.session.every(d=>d.fromCache)'),true);
});
test('重复行名称各自核对；过期记录只作参考，人工结论保留',async t=>{
 let count=0;
 const run=await workstation(t,async url=>!isCs(url)?'':++count===1?cs('GB 50202-2018','正确名称'):'访问超出允许范围');
 await run("pendingImport={ledger:[{code:'GB 50202-2018',name:'正确名称'},{code:'gb50202—2018',name:'另一名称'}],records:[]};confirmImport();startAutoCheck()");
 assert.equal(count,1);assert.equal(run('state.ledger.length'),2);assert.equal(run('state.session[0].status'),'valid');
 assert.equal(run('state.session[1].status'),'valid');assert.equal(run('state.session[1].nameMismatch'),true);
 await run("sessionField(state.session[1].id,'status','other');snapshotBatch();state=load();retryUnknown()");
 assert.equal(count,1);assert.equal(run('state.session[1].manual'),true);
 await run("state.session[0].verifiedAt=new Date(Date.now()-90000000).toISOString();startAutoCheck()");
 assert.equal(count,2);assert.equal(run('state.session[0].status'),'');assert.match(run('state.session[0].reference'),/过期/);
});

test('无编码、错误标注 GBK、GBK 原文均能识别访问超限',()=>{
 const {decodePage,deniedPage}=require('../service/search.cjs');
 const refusal=Buffer.from('访问超出允许范围');
 assert(deniedPage(decodePage(refusal)));
 assert(deniedPage(decodePage(refusal,'text/html; charset=gbk')));
 assert(deniedPage(decodePage(Buffer.from('b7c3cecab3acb3f6d4cad0edb7b6cea7','hex'))));
 assert.equal(deniedPage(cs('GB 50202-2018','样例')),false);
});
test('名称不一致时只补一次名称，名称检索受限后不再发请求',async()=>{
 const hits=[];
 const batch={};
 const r=await lookup('GB 50202-2018','台账名称',async url=>{
  if(!isCs(url))return '';
  hits.push(url);
  return hits.length===1?cs('GB 50202-2018','原本名称'):'访问超出允许范围';
 },batch);
 assert.equal(hits.length,2);assert.equal(r.nameMismatch,true);assert.equal(batch.restricted,true);
});

test('交通运输部公告先于滞后的现行标记，并按实施日期执行',async()=>{
 const get=async()=>{throw Error('不应发起网络请求');};
 for(const [code,next,imp] of [
  ['JTG E50—2006','JTG 3460-2026','2026-08-01'],['JTG／T D32—2012','JTG/T 3332-2026','2026-07-01'],
  ['JTG D40-2011','JTG 3340-2026','2026-10-01'],['JTG/T E61-2014','JTG/T 5212-2026','2026-09-01']
 ]){
  const r=await lookup(code,'',get);
  assert.equal(r.status,'updated');assert.equal(r.newCode,next);assert.equal(r.newImpDate,imp);
  assert.ok(r.newName);assert.ok(r.newPubDate);assert.match(r.sourceUrl,/xxgk\.mot\.gov\.cn/);
 }
});
test('跨代号冲突通用复核：未收录的 JTG/JTG/T、分部分号及 GB/T',async()=>{
 for(const [old,next,kind] of [['JTG A80-2012','JTG 9898-2024','HB'],['JTG/T X11-2008','JTG/T 6777-2026','HB'],['JTG F22/1-2005','JTG 4321-2024','HB'],['GB/T 9010.3-2005','GB/T 9010.3-2024','GB']]){
  const oldRow=official(old,'示例规范','现行',kind);
  const newRow=official(next,'示例规范','现行',kind).replace('ADA12','A543B');
  for(const [label,prior,date,expected] of [
   ['全部代替标准',old,'2025-01-01','updated'],['全部代替标准',old+'0','2025-01-01',''],
   ['部分代替标准',old,'2025-01-01',''],['全部代替标准',old.replace('/1-','/2-')+'X','2025-01-01',''],
   ['全部代替标准',old,'2099-01-01','valid'],['全部代替标准',old,'',''],['超时',old,'','']
  ]){
   const hits=[];
   const r=await lookup(old,'示例规范',async url=>{
    hits.push(url);
    if(isCs(url))return cs(old,'示例规范');
    if(url.includes('Detailed')){
     if(label==='超时')throw Error('超时');
     return detail(next,'示例规范','现行','<dt>'+label+'</dt><dd>'+prior+'</dd><dt>实施日期</dt><dd>'+date+'</dd>');
    }
    return kind==='GB'||new URL(url).searchParams.get('q')==='示例规范'?oldRow+newRow:oldRow;
   });
   assert.equal(r.status,expected,[old,label,prior,date].join('|'));
   assert.equal(hits.filter(isCs).length,0);
   if(expected==='updated')assert.equal(r.newCode,next);
   if(expected==='valid')assert.equal(r.validUntil,date);
  }
 }
});
test('旧版本的错误缓存不复用，核对名称不一致仍保留明确的废止结论',async t=>{
 const run=await workstation(t,async()=>{throw Error('不应联网');});
 await run("state.ledger=[{id:'L',code:'JTG E50-2006',name:'名称有误'}];state.batches=[{id:'old',rows:[{id:'D',code:'JTG E50-2006',matchedCode:'JTG E50-2006',name:'名称有误',matchedName:'名称有误',sourceUrl:'https://jtst.mot.gov.cn/',sourceName:'旧目录',verifiedAt:new Date().toISOString(),status:'valid'}]}];startAutoCheck()");
 assert.equal(run('state.session[0].status'),'updated');assert.equal(run('state.session[0].nameMismatch'),true);
 assert.equal(run('state.session[0].newCode'),'JTG 3460-2026');assert.equal(run('state.batches[0].rows[0].status'),'valid');
});
test('人工选择已作废可保存替代信息、日期和备注，历史重开后只更新对应的台账行',async t=>{
 const run=await workstation(t,async()=>{throw Error('不应联网');});
 run("state.ledger=['A','B'].map(id=>({id,code:'GB/T 4508-2010',name:'沥青延度测定方法',ctrlNo:'受控'+id}));newManualCheck();");
 run("const reviewValues={status:'obsolete',newCode:'GB/T 4508-2025',newName:'沥青延度测定法',newPubDate:'2025-10-05',newImpDate:'2026-05-01',remark:'人工已核对'}; $('checkEditDialog').dataset={row:state.session[1].id}; $('checkEditContent').querySelector=q=>({value:reviewValues[q.split('\"')[1]]});saveReview();");
 run("state=load();viewBatch(state.batches[0].id);");
 for(const k of ['status','newCode','newName','newPubDate','newImpDate','remark'])assert.equal(run('state.session[1].'+k),run('reviewValues.'+k));
 assert.match(run("$('checkList').innerHTML"),/已购买，更新台账/);
 run("updateLedger(state.session[1].id,'session');state=load()");
 assert.equal(run('state.ledger[0].code'),'GB/T 4508-2010');
 assert.equal(run('state.ledger[1].code'),'GB/T 4508-2025');assert.equal(run('state.ledger[1].name'),'沥青延度测定法');
 assert.equal(run('state.ledger[1].pubDate'),'2025-10-05');assert.equal(run('state.ledger[1].impDate'),'2026-05-01');
 assert.equal(run('state.ledger[1].ctrlNo'),'受控B');assert.equal(run('state.batches[0].rows[1].code'),'GB/T 4508-2010');
});

// Minimal public result fragments. Other catalogue hits must not supply a neighbouring row's status.
const book=(code,name,status='现行',more='')=>'<h4 class="search-tit clearfix"><a target="_blank" href="https://ebook.chinabuilding.com.cn/zbooklib/book/detail/show?SiteID=1&bookID=60377"><font color=red>'+code+'</font>：'+name+'</a><span class="active">'+status+'</span></h4>'+more;
const library=(code,name,status='现行')=>{
 const id='c0962a89d55252fa765e1ed3377edccb';
 return '<div class="list-item"><span class="label" style="color:green">'+status+'</span><a class="title" href="/standard/detail/'+id+'" target="_blank">'+code+'</a><div class="title2" data-id="'+id+'">'+name+'</div></div>';
};
test('工程建设、团体和其他行业标准先查公开题录，完整命中不访问工标网',async()=>{
 const cases=[
  ['JGJ 55-2011','普通混凝土配合比设计规程','6.2.5'],
  ['JGJ/T 98-2010','砌筑砂浆配合比设计规程'],
  ['GB/T 50080-2016','普通混凝土拌合物性能试验方法标准'],
  ['JGJ/T 70-2009','建筑砂浆基本性能试验方法标准'],
  ['JGJ/T 193-2009','混凝土耐久性检验评定标准'],
  ['GB 50164-2011','混凝土质量控制标准','6.1.2']
 ];
 const hits=[];
 for(const [code,name,note] of cases){
  const r=await lookup(code,'《'+name+'》',async url=>{
   hits.push(url);
   return book(new URL(url).searchParams.get('SearchKey'),name);
  });
  assert.equal(r.status,'valid');assert.equal(r.nameMismatch,false);assert.equal(r.csRequests,0);
  assert.equal(r.sourceName,'国标电子书库');
  if(note)assert.ok(r.clauseNote.includes(note));
 }
 for(const code of ['T/CECS G： D41-01-2020','CECS 203-2021','NB/SH/T 0737-2014']){
  const r=await lookup(code,'样本',async url=>{
   hits.push(url);
   return library('CECS 203-2019','其他','废止')+library(new URL(url).searchParams.get('keyword'),'样本');
  });
  assert.equal(r.status,'valid');assert.equal(r.sourceName,'国家数字标准馆');
  assert.equal(r.csRequests,0);
 }
 assert.equal(hits.filter(isCatalogue).length,9);assert.equal(hits.filter(isCs).length,0);
 assert.equal(hits.filter(u=>u.includes('std.samr.gov.cn')).length,2);
 assert.equal(new URL(hits[6]).searchParams.get('keyword'),'T/CECS G:D41-01-2020');
});
test('网页脚本、隐藏字段和登录组件不触发整批停用，真正的验证码和限流仍能识别',async()=>{
 const normal=cs('CECS 203-2021','样本')+'<form>请填写验证码<input name="captcha"></form>';
 const batch={};
 const r=await lookup('CECS 203-2021','样本',async url=>isCs(url)?'<script>alert("访问超出允许范围")</script><!-- 安全验证 -->'+normal:'',batch);
 assert.equal(r.status,'valid');assert.equal(r.csRequests,1);assert.ok(!batch.restricted);
 const {deniedPage}=require('../service/search.cjs');
 assert.equal(deniedPage('<input type="hidden" name="captcha">'),false);
 for(const html of ['<script>alert("访问超出允许范围")</script>','<title>验证码</title>','<img src="captcha.jpg">','访问过于频繁','访问已经超出允许范围'])assert.ok(deniedPage(html));
});
test('工标网受限后仍核对其他目录，历史重载保留条文警示，补查只查未完成的行',async t=>{
 const seen=[];
 const run=await workstation(t,async url=>{
  seen.push(url);
  if(isCs(url))throw Object.assign(Error('拒绝'),{httpStatus:429});
  if(url.includes('chinabuilding'))return book('JGJ55-2011','设计规程');
  return library('T/CECS G:D41-01-2020','团标');
 });
 await run("state.ledger=['CECS 213-2020','JGJ 55-2011','T/CECS G： D41-01-2020'].map((code,i)=>({id:'id'+i,name:['未知','设计规程','团标'][i],code}));startAutoCheck()");
 assert.equal(seen.filter(isCs).length,1);
 assert.match(run('state.session[0].message'),/返回 HTTP 429/);
 assert.equal(run("state.session.filter(r=>r.status==='valid'&&!r.sourceRestricted).length"),2);
 run('state=load()');
 assert.match(run('checkInfo(state.session[1])'),/6\.2\.5/);
 assert.match(run('checkInfo(state.session[1])'),/mohurd\.gov\.cn/);
 assert.match(run('checkInfo(state.session[2])'),/国家数字标准馆/);
 seen.length=0;await run('retryUnknown()');
 assert.equal(seen.length,4);assert.equal(seen.filter(isCs).length,1);
 assert.deepEqual(seen.map(s=>{const u=new URL(s);return u.searchParams.get('keyword')||u.searchParams.get('q');}),['CECS 213-2020','CECS 213-2020','未知','未知']);
});
test('目录超时或受限仅影响该来源，另一目录仍可验证',async()=>{
 for(const fail of [new Error('连接超时'),Object.assign(new Error('受限'),{httpStatus:403}),'访问超出允许范围']){
  const batch={},hits=[];
  for(const code of ['JGJ 11-2012','JGJ 12-2012']){
   const r=await lookup(code,'样例',async url=>{
    hits.push(url);
    if(url.includes('ndls'))return library(code,'样例');
    if(typeof fail==='string')return fail;
    throw fail;
   },batch);
   assert.equal(r.status,'valid');assert.equal(r.sourceRestricted,false);
  }
  assert.equal(hits.filter(isCs).length,0);
  assert.equal(hits.filter(u=>u.includes('chinabuilding')).length,fail.message==='连接超时'?2:1);
 }
});
test('目录的状态、时点、分部号及版本冲突时不误报，公告仍优先',async()=>{
 const id='JGJ/T 900.1-2020',a=book(id,'样例');
 for(const html of [book('JGJ/T 900.2-2020','样例'),book(id,'样例','部分废止'),
  a+book(id,'样例','废止'),a+book('JGJ/T 900.1-2025','样例'),
  a+'<div>实施日期：2099-01-01</div>',a+'<div>废止日期：2021-01-01</div>']){
  const r=await lookup(id,'样例',async url=>url.includes('chinabuilding')?html:'',{restricted:true});
  assert.equal(r.status,'');assert.equal(r.verifiedAt,undefined);
 }
 const r=await lookup('JTG E50-2006','',async()=>library('JTG E50-2006','旧版'));
 assert.equal(r.status,'updated');assert.equal(r.newCode,'JTG 3460-2026');
});

const edition=(code,name,status,old,pub,imp,field='全部代替标准')=>detail(code,name,status,
 '<dt>发布日期</dt><dd>'+pub+'</dd><dt>实施日期</dt><dd>'+imp+'</dd><dt>'+field+'</dt><dd>'+old+'</dd>');
test('失效行业标准按原版正式名称找新版，用新版详情的全部代替字段反查',async()=>{
 for(const [old,next,name,pub,imp] of [
  ['JT/T 329-2010','JT/T 329-2025','公路桥梁预应力钢绞线用锚具、夹具和连接器','2025-03-24','2025-07-01'],
  ['NB/SH/T 0737-2014','NB/SH/T 0737-2025','沥青弹性恢复测定法 延度仪法','2025-12-18','2026-06-18']
 ]){
  const queries=[];
  const r=await lookup(old,'台账错名',async url=>{
   const u=new URL(url),id=u.searchParams.get('id'),q=u.searchParams.get('q');
   queries.push(q||id);
   if(q===old)return official(old,name,'废止','HB');
   if(id==='ADA12')return detail(old,name,'废止');
   if(q===name)return official(next,name,'现行','HB').replace('ADA12','ADC19');
   if(id==='ADC19')return edition(next,name,'现行',old,pub,imp);
   return '';
  });
  assert.deepEqual(queries,[old,'ADA12',name,'ADC19']);
  assert.deepEqual([r.status,r.matchedName,r.newCode,r.newName,r.newPubDate,r.newImpDate],['updated',name,next,name,pub,imp]);
  assert.equal(r.nameMismatch,true);assert.equal(r.csRequests,0);assert.match(r.newSourceUrl,/ADC19/);
 }
});
test('废止且无整本替代证据，保留 F，不将同名或部分代替误认为新版',async()=>{
 for(const field of ['部分代替标准','相近标准','全部代替标准']){
  const r=await lookup('JT/T 123-2011','试验',async url=>{
   const u=new URL(url),id=u.searchParams.get('id');
   if(id==='ADA12')return detail('JT/T 123-2011','试验','废止');
   if(id==='FA11')return edition('JT/T 123-2023','试验','现行','JT/T 123-2010','2023-03-01','2024-06-02',field);
   if(url.includes('jtst'))return official('JT/T 123-2011','试验','废止','HB')+official('JT/T 123-2023','试验','现行','HB').replace('ADA12','FA11');
   return '';
  });
  assert.equal(r.status,'obsolete');assert.ok(!r.newCode);assert.match(r.message,/未核实完整替代/);
 }
});
test('新版已发布未实施，保留现行、完整带回新版信息并设定缓存失效日',async()=>{
 const old='GB/T 8012-2020',next='GB/T 8012-2026';
 for(const direct of [true,false]){
  const r=await lookup(old,'试验',async url=>{
   if(url.includes('id=ADA12'))return detail(old,'试验','现行','当前标准 即将被以下标准替代 <p><a href="/gb/search/gbDetailed?id=AAA3">'+next+'</a>（全部代替）</p> 基础信息');
   if(url.includes('id=AAA3'))return edition(next,'新版试验','即将实施',old,'2026-01-05','2099-01-31');
   return official(old,'试验')+(direct?'':official(next,'新版试验','即将实施').replace('ADA12','AAA3'));
  });
  assert.deepEqual([r.status,r.upcoming,r.newCode,r.newName,r.newPubDate,r.newImpDate,r.validUntil,r.csRequests],
   ['valid',true,next,'新版试验','2026-01-05','2099-01-31','2099-01-31',0]);
 }
});
test('名称错误也正常查新，一键更正对应台账行，保留历史原名和其他字段',async t=>{
 const code='GB/T 4507-2014',name='沥青软化点测定法 环球法';
 const run=await workstation(t,async url=>url.includes('Detailed')?detail(code,name,'现行'):official(code,name),true);
 await run("state.ledger=['甲','乙'].map((v,i)=>({id:'id'+i,code:'GB/T 4507-2014',name:'错名'+v,ctrlNo:'受控'+v,copies:i+2}));startAutoCheck()");
 assert.equal(run("state.session.every(r=>r.status==='valid'&&r.nameMismatch)"),true);
 assert.match(run("$('checkList').innerHTML"),/沥青软化点测定法 环球法.*名称错误.*更新名称/);
 assert.match(run("normReport(currentCheckPlan()).pages[0][0].values[7]"),/名称错误.*沥青软化点测定法 环球法/);
 run("state=load();updateLedgerName(state.session[1].id);state=load()");
 assert.deepEqual(Array.from(run('state.ledger.map(r=>r.name)')),['错名甲',name]);
 assert.equal(run('state.ledger[1].ctrlNo'),'受控乙');assert.equal(run('state.ledger[1].copies'),3);
 assert.equal(run('state.batches[0].rows[1].name'),'错名乙');
 assert.match(run('nameCell(state.session[1])'),/名称已更新/);
 run("state.ledger[0].name='另行手改';updateLedgerName(state.session[0].id)");
 assert.equal(run('state.ledger[0].name'),'另行手改');
});
test('名称更新只取旧编号对应名称，不能把未来版或替代版名称写回旧号',async t=>{
 const run=await workstation(t,async url=>url.includes('Detailed')?edition('JT/T 120-2026','新版名称','现行','JT/T 120-2011','2025-09-01','2026-03-01'):
  official('JT/T 120-2011','原版正式名称','现行','HB')+official('JT/T 120-2026','新版名称','现行','HB').replace('ADA12','AAA3'));
 await run("state.ledger=[{id:'R',code:'JT/T 120-2011',name:'错误名称'}];startAutoCheck()");
 run('updateLedgerName(state.session[0].id)');
 assert.equal(run('state.ledger[0].name'),'原版正式名称');assert.equal(run('state.ledger[0].code'),'JT/T 120-2011');
 assert.equal(run('state.session[0].newName'),'新版名称');
});

test('编号候选不符时按名称补查，能找回原号则正常确认，两次未命中才提示编号错误',async()=>{
 const code='CECS 602-2020',name='混凝土试验';
 for(const found of [true,false]){
  const queries=[];
  const r=await lookup(code,name,async url=>{
   const u=new URL(url);
   if(isCs(url))return cs('CECS 650-2020','其他测试');
   const q=u.searchParams.get('keyword');queries.push(q);
   return found&&q===name?library(code,name):'';
  });
  assert.ok(queries.includes(name));
  if(found){assert.equal(r.status,'valid');assert.equal(r.matchedCode,code);}
  else{assert.equal(r.status,'');assert.match(r.message,/编号错误/);}
  assert.doesNotMatch(r.message,/候选缺少完整编号/);
 }
 for(const why of ['访问超出允许范围','连接超时']){
  const r=await lookup(code,name,async url=>{
   if(!isCs(url))return '';
   if(why==='连接超时')throw Error(why);
   return why;
  });
  assert.equal(r.status,'');assert.doesNotMatch(r.message,/编号错误/);assert.match(r.message,/受限|超时/);
 }
});
test('Excel 缺编号行保留，空编号按不同名称分别查询和缓存，缺编号列也能导入',async t=>{
 const hits=[];
 const run=await workstation(t,async url=>{
  hits.push(url);
  const q=new URL(url).searchParams.get('keyword');
  if(url.includes('ndls')&&q==='材料甲')return library('CECS 123-2011','材料甲');
  if(url.includes('ndls')&&q==='材料乙')return library('CECS 456-2021','材料乙');
  return '';
 },true);
 run("function book127(data){const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet(data),'台账');return w}");
 assert.equal(run("parseWorkbook(book127([['标准名称'],['测试规范']])).ledger.length"),1);
 await run("pendingImport=parseWorkbook(book127([['标准编号','标准名称'],['','材料甲'],['','《材料乙》'],['','未知规范'],['','材料甲']]));confirmImport();startAutoCheck()");
 assert.equal(run('state.session.length'),4);
 assert.equal(run('state.session[0].matchedCode'),'CECS 123-2011');
 assert.equal(run('state.session[1].matchedCode'),'CECS 456-2021');
 assert.equal(run('state.session[3].matchedCode'),'CECS 123-2011');
 assert.match(run('state.session[2].message'),/缺少编号/);
 assert.match(run("$('checkList').innerHTML"),/按名称查到 CECS 456/);
 assert.equal(hits.filter(url=>url.includes('ndls')).length,3);
 assert.equal(hits.filter(isCs).length,1);
 assert.equal(run("normReport(currentCheckPlan()).pages[0][2].values[5]"),'待核实');
 const exported=await run('makeNormWorkbook([currentCheckPlan()]).arrayBuffer()');
 assert.ok(exported.byteLength>500);
 const output=run('XLSX').read(exported,{type:'array'});
 const rows=run('XLSX').utils.sheet_to_json(output.Sheets[output.SheetNames[0]],{header:1});
 assert.ok(rows.some(row=>row[2]==='材料甲'&&row[3]==='Y'&&row[7].includes('CECS 123-2011')));
 assert.ok(rows.some(row=>row[2]==='未知规范'&&row[5]==='待核实'&&row[7].includes('缺少编号')));
 hits.length=0;await run('state=load();startAutoCheck()');
 assert.equal(run('state.session.filter(r=>r.fromCache).length'),3);
 assert.equal(hits.filter(url=>url.includes('ndls')).length,1);
 assert.equal(run("state.ledger.every(d=>!d.code)"),true);
});
test('同名分册及多版本不猜编号，错误编号不把同名候选当作已替代',async()=>{
 const name='高速公路施工标准化技术指南';
 const variants=['（第一分册）工地建设','','CECS 15-2020'];
 for(const code of variants){
  const r=await lookup(code,name,async url=>{
   if(!url.includes('ndls')||new URL(url).searchParams.get('keyword')!==name)return '';
   return library('DB51/T 2428-2017',name)+(code?'':library('DB51/T 2428-2025',name));
  });
  assert.equal(r.status,'');assert.ok(!r.newCode);assert.ok(r.candidates.length);
  assert.match(r.message,code.includes('CECS')?/核对编号/:/缺少编号/);
 }
});
test('旧正式版记录只补缺少替代信息的失效行，不重查完整结论和人工行',async t=>{
 const calls=[];
 const run=await workstation(t,async url=>{
  calls.push(url);
  if(url.includes('id=ADA12'))return detail('JT/T 329-2010','试验','废止');
  if(url.includes('id=F123'))return edition('JT/T 329-2025','新版试验','现行','JT/T 329-2010','2025-03-24','2025-07-01');
  return official('JT/T 329-2010','试验','废止','HB')+official('JT/T 329-2025','新版试验','现行','HB').replace('ADA12','F123');
 });
 run("state.session=[{code:'JT/T 329-2010',status:'obsolete'},{code:'JT/T 136-2015',status:'valid'},{code:'JT/T 121-2016',status:'obsolete',manual:true}].map((r,i)=>checkRow({...r,id:'d'+i,verifiedAt:new Date().toISOString(),evidenceVersion:'1.2.5',name:'试验'}));snapshotBatch()");
 await run('state=load();retryUnknown()');
 assert.equal(calls.length,3);assert.equal(run('state.session[0].newCode'),'JT/T 329-2025');
 assert.equal(run('state.session[0].newName'),'新版试验');
 assert.equal(run('state.session[2].manual'),true);
 calls.length=0;await run('state=load();retryUnknown()');assert.equal(calls.length,0);
});

test('行业目录缺失时，国家数字标准馆必须新旧详情双向吻合，部分替代、错版和错指向均不补写',async()=>{
 const old='NB/SH/T 0737-2014',next='NB/SH/T 0737-2025',name='沥青弹性恢复测定法 延度仪法';
 const aid='c0962a89d55252fa765e1ed3377edccb',bid='aaaa1111bbbb2222cccc3333dddd4444';
 const records=library(old,name,'作废')+library(next,name).replaceAll(aid,bid);
 for(const mode of ['完整','部分','错版','错指向']){
  const r=await lookup(old,name,async url=>{
   if(!url.includes('ndls'))return '';
   if(!url.includes('/detail/'))return records;
   const current=url.endsWith(aid);
   const info=current?{yf001:aid,a100:old,a298:name,a000:'作废',a206:'2026-06-18',
    a461list:['被'+next+(mode==='部分'?'部分':'')+'代替']}:
    {yf001:mode==='错指向'?aid:bid,a100:next,a298:name,a000:'现行',a101:'2025-12-18',a205:'2026-06-18',
     a462list:[mode==='错版'?'NB/SH/T 0737-2003':old]};
   return '<script>let standard = '+JSON.stringify(info)+';</script>';
  });
  assert.equal(r.status,mode==='完整'?'updated':'obsolete');assert.equal(r.newCode,mode==='完整'?next:undefined);
  assert.equal(r.csRequests,0);
 }
});
test('同名分册分别核对，重复名称在同批只向每个目录查询一次',async t=>{
 const hits=[];
 const run=await workstation(t,async url=>{
  hits.push(url);return url.includes('ndls')?library('DB51/T 2428-2017','高速公路施工标准化技术指南','作废'):'';
 });
 await run("state.ledger=['（第一分册）工地建设','（第二分册）路基工程','（第三分册）路面工程'].map((code,i)=>({code,id:'V'+i,name:'《高速公路施工标准化技术指南》'}));startAutoCheck()");
 assert.equal(hits.length,2);assert.equal(hits.filter(isCs).length,0);
 assert.equal(run('state.session.every(d=>!d.status&&d.message.includes("缺少编号")&&d.message.includes("分册"))'),true);
 hits.length=0;await run("retryUnknown()");assert.equal(hits.length,2);
});
test('已发布未实施的新版在列表、历史和导出保留 Y 和两项日期，实施日后缓存失效',async t=>{
 const run=await workstation(t,async url=>url.includes('Detailed')?
  edition('GB/T 36344-2026','信息技术 数据质量评价指标','即将实施','GB/T 36344-2018','2026-10-30','2099-05-01'):
  official('GB/T 36344-2018','信息技术 数据质量评价指标')+official('GB/T 36344-2026','信息技术 数据质量评价指标','即将实施').replace('ADA12','B2A3'),true);
 await run("state.ledger=[{id:'A',code:'GB/T 36344-2018',name:'信息技术 数据质量评价指标'}];startAutoCheck()");
 run('state=load();renderChecks()');
 const html=run("$('checkList').innerHTML");
 assert.match(html,/已发布，尚未实施/);assert.match(html,/GB\/T 36344-2026/);assert.match(html,/2099-05-01/);assert.doesNotMatch(html,/已购买/);
 const values=run('normReport(currentCheckPlan()).pages[0][0].values');
 assert.equal(values[3],'Y');assert.equal(values[4],'');assert.match(values[6],/36344-2026/);
 assert.match(values[7],/2026-10-30.*2099-05-01/);
 assert.equal(run('recentEvidence().size'),1);
 assert.equal(run("state.batches[0].rows[0].validUntil='2025-01-01';recentEvidence().size"),0);
});

test('工标网同时列出尚未实施版时必须读到明确替代关系才回填',async()=>{
 const old='CECS 670-2019',next='CECS 670-2026';
 for(const prior of [old,'CECS 670-2017']){
  const r=await lookup(old,'试验',async url=>{
   if(!isCs(url))return '';
   if(!url.includes('/detail/'))return cs(old,'试验')+cs(next,'新版试验','即将实施').replace('mClk(1)','mClk(2)');
   return '<tr><td>标准编号：'+next+'</td><td>中文名称：新版试验</td><td>标准状态：即将实施</td><td>发布日期：2026-10-20</td><td>实施日期：2099-01-05</td><td>替代情况：代替 '+prior+'</td></tr>';
  });
  assert.equal(r.status,prior===old?'valid':'');assert.equal(!!r.upcoming,prior===old);
  if(prior===old)assert.equal(r.newCode,next);
 }
});
test('旧版详情只有整本替代编号，新版详情超时可按明确的新编号取正式名称',async()=>{
 const old='GB/T 122-2001',next='GB/T 122-2025';
 const r=await lookup(old,'旧版',async url=>{
  if(url.includes('id=ADA12'))return detail(old,'旧版','废止','当前标准 被以下标准替代 <p><a href="/gb/search/gbDetailed?id=BBB3">'+next+'</a>（全部代替）</p> 基础信息');
  if(url.includes('id=BBB3'))throw Error('连接超时');
  return new URL(url).searchParams.get('q')===old?official(old,'旧版','废止'):official(next,'新版正式名称');
 });
 assert.equal(r.status,'updated');assert.equal(r.newCode,next);assert.equal(r.newName,'新版正式名称');assert.equal(r.csRequests,0);
});
