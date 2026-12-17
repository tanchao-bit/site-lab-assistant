'use strict';
const $=id=>document.getElementById(id),KEY='norm-assistant-v2',STATUSES={valid:'现行有效',obsolete:'已作废',updated:'已更新',other:'其他'};
const uid=()=>globalThis.crypto?.randomUUID?.()||'n'+Date.now().toString(36)+Math.random().toString(36).slice(2);
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normCode=v=>String(v??'').toUpperCase().replace(/[\s《》]/g,'').replace(/[∕／]/g,'/').replace(/[—–－]/g,'-');
const text=v=>String(v??'').trim();
function fresh(){return {version:2,settings:{labName:'',cycleDays:180,apiBase:'',exportSource:false},ledger:[],records:[],session:[],distribution:[],sessionDate:today(),editDraft:null};}
function safeRow(d,record=false){
 const r={id:/^[\w-]{1,80}$/.test(d.id||'')?d.id:uid()};
 for(const k of ['code','name','ctrlNo','pubDate','impDate','remark','newCode','newName','newInfo','newPubDate','newImpDate','sourceUrl','labName','publisher','sender','receiver','sendDate','returner','returnDate'])r[k]=text(d[k]).slice(0,k==='remark'?5000:1000);
 r.copies=d.copies===''||d.copies==null?'':Math.max(0,Number(d.copies)||0);
 if(record){r.status=Object.hasOwn(STATUSES,d.status)?d.status:'';r.date=dateText(d.date||d.checkDate);}
 return r;
}
function normalizeState(raw){
 const n=fresh(),s=raw.settings||{};
 n.settings={labName:text(s.labName).slice(0,300),cycleDays:Math.max(1,Math.min(3650,Number(s.cycleDays||s.checkCycleDays)||180)),apiBase:text(s.apiBase),exportSource:!!s.exportSource};
 n.ledger=(raw.ledger||raw.standardsLedger||[]).map(d=>safeRow(d));
 n.records=(raw.records||raw.checkRecords||[]).flatMap(d=>d.results?d.results.map(v=>safeRow({...v,checkDate:d.checkDate,labName:d.labName,status:v.status||(v.valid?'valid':v.obsolete?'obsolete':'')},true)):safeRow(d,true));
 n.distribution=(raw.distribution||raw.distributionLedger||[]).map(d=>safeRow(d));
 n.session=(raw.session||raw.checkSession||[]).map(d=>({...safeRow(d,true),ledgerId:d.ledgerId||n.ledger[d.ledgerIdx]?.id||n.ledger.find(v=>normCode(v.code)===normCode(d.code))?.id,suggestion:d.suggestion&&typeof d.suggestion==='object'?d.suggestion:null}));
 n.sessionDate=dateText(raw.sessionDate)||today();
 if(raw.editDraft&&['ledger','distribution'].includes(raw.editDraft.type))n.editDraft=raw.editDraft;
 for(const arr of [n.ledger,n.records,n.session,n.distribution]){const ids=new Set();for(const r of arr){if(ids.has(r.id))r.id=uid();ids.add(r.id);}}
 return n;
}
let loadError='';
function load(){try{const raw=localStorage.getItem(KEY);return raw?normalizeState(JSON.parse(raw)):fresh();}catch(e){loadError='本机数据无法读取，原数据未被覆盖。请勿清理浏览器数据，联系维护人员处理。';return fresh();}}
let state=load(),selectedLedger=new Set(),selectedRecords=new Set(),activeTab='ledger',editType='',editId='',pendingImport=null,queryController=null,queryRunning=false,queryStop=false;
function persist(){
 if(loadError){$('storageWarning').hidden=false;$('storageWarning').textContent=loadError;return false;}
 try{localStorage.setItem(KEY,JSON.stringify(state));$('storageWarning').hidden=true;$('saveStatus').textContent='已自动暂存';return true;}catch(e){$('storageWarning').hidden=false;$('saveStatus').textContent='暂存失败';return false;}
}
function toast(msg,error=false){$('toast').textContent=msg;$('toast').style.background=error?'#a22d2d':'#173b5c';$('toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').style.display='none',4500);}
function setLab(v){state.settings.labName=v;persist();}
function tab(name){activeTab=name;document.querySelectorAll('.panel').forEach(e=>e.classList.toggle('active',e.id===name));document.querySelectorAll('nav button').forEach(e=>e.classList.toggle('active',e.dataset.tab===name));render();}
function render(){renderLedger();renderRecords();renderChecks();renderDistribution();renderReminder();}
function ledgerFiltered(){const q=$('ledgerSearch').value.toLowerCase();return state.ledger.filter(d=>[d.code,d.name,d.ctrlNo].join(' ').toLowerCase().includes(q));}
function recordFiltered(){const q=$('recordSearch').value.toLowerCase(),m=$('recordMonth').value,date=$('recordDate').value;return state.records.filter(d=>(!q||[d.code,d.name].join(' ').toLowerCase().includes(q))&&(!m||d.date.startsWith(m))&&(!date||d.date===date)).slice().sort((a,b)=>b.date.localeCompare(a.date));}
function checkAllBox(id,rows,selection){$(id).checked=rows.length>0&&rows.every(d=>selection.has(d.id));$(id).indeterminate=rows.some(d=>selection.has(d.id))&&!$(id).checked;}
function renderLedger(){
 const rows=ledgerFiltered();$('ledgerCount').textContent=`共 ${state.ledger.length} 条，已选 ${selectedLedger.size} 条`;
 $('ledgerBody').innerHTML=rows.map((d,i)=>`<tr><td><input type="checkbox" aria-label="选择 ${esc(d.code)}" ${selectedLedger.has(d.id)?'checked':''} onchange="toggleSelection('ledger','${d.id}',this.checked)"></td><td>${i+1}</td><td>${esc(d.code)}</td><td>${esc(d.name)}</td><td>${esc(d.copies)}</td><td>${esc(d.ctrlNo)}</td><td>${esc(d.pubDate)}</td><td>${esc(d.impDate)}</td><td>${esc(d.remark)}</td><td><div class="row-actions"><button class="small" onclick="editLedger('${d.id}')">编辑</button><button class="small danger" onclick="deleteRow('ledger','${d.id}')">删除</button></div></td></tr>`).join('')||'<tr><td colspan="10" class="empty">暂无规范，先导入Excel或添加规范。</td></tr>';
 checkAllBox('allLedger',rows,selectedLedger);
}
function toggleSelection(type,id,value){const s=type==='ledger'?selectedLedger:selectedRecords;value?s.add(id):s.delete(id);type==='ledger'?renderLedger():renderRecords();}
function selectLedger(value){ledgerFiltered().forEach(d=>value?selectedLedger.add(d.id):selectedLedger.delete(d.id));renderLedger();}
function selectRecords(value){recordFiltered().forEach(d=>value?selectedRecords.add(d.id):selectedRecords.delete(d.id));renderRecords();}
function renderRecords(){
 const rows=recordFiltered();$('recordsCount').textContent=`当前 ${rows.length} 条`;
 $('recordsBody').innerHTML=rows.map((d,i)=>`<tr><td><input type="checkbox" aria-label="选择查新记录 ${esc(d.code)}" ${selectedRecords.has(d.id)?'checked':''} onchange="toggleSelection('records','${d.id}',this.checked)"></td><td>${i+1}</td><td>${esc(d.code)}</td><td>${esc(d.name)}</td><td class="${d.status||'pending'}">${STATUSES[d.status]||'待核实'}</td><td>${esc(d.newInfo||[d.newCode,d.newName].filter(Boolean).join(' '))}</td><td>${esc(d.date)||'未填写'}</td><td>${esc(d.remark)}</td><td><div class="row-actions">${d.status==='updated'?`<button class="small" onclick="updateLedger('${d.id}','records')">更新台账</button>`:''}<button class="small danger" onclick="deleteRow('records','${d.id}')">删除</button></div></td></tr>`).join('')||'<tr><td colspan="9" class="empty">暂无对应查新记录。</td></tr>';
 checkAllBox('allRecords',rows,selectedRecords);
}
function resetRecordFilters(){for(const id of ['recordSearch','recordMonth','recordDate'])$(id).value='';selectedRecords.clear();renderRecords();}
function deleteRow(type,id){if(!confirm('确定删除这条记录？删除后不能撤销，已导出的文件不受影响。'))return;state[type]=state[type].filter(d=>d.id!==id);selectedLedger.delete(id);selectedRecords.delete(id);persist();render();toast('已从本机删除。');}
const ledgerFields=[['code','标准代号（可留空）','text',false],['name','标准名称','text',true],['copies','份数','number'],['ctrlNo','受控编号','text'],['pubDate','发布日期','date'],['impDate','实施日期','date'],['remark','备注','textarea']];
const distributionFields=[['code','标准代号','text',true],['name','标准名称','text',true],['publisher','出版单位','text'],['sender','发放人','text'],['receiver','领用人','text'],['sendDate','发放日期','date'],['returner','回收人','text'],['returnDate','回收日期','date'],['remark','备注','textarea']];
function openEdit(type,id,draft){
 editType=type;editId=id||'';const d=draft||state[type].find(x=>x.id===id)||{copies:1};const fields=type==='ledger'?ledgerFields:distributionFields;
 $('editTitle').textContent=(id?'编辑':'添加')+(type==='ledger'?'规范':'发放记录');
 $('editFields').innerHTML=fields.map(([k,label,t,req])=>`<label class="${t==='textarea'?'wide':''}">${label}${t==='textarea'?`<textarea name="${k}" maxlength="5000" rows="3">${esc(d[k])}</textarea>`:`<input name="${k}" type="${t}" value="${esc(d[k]??'')}" ${req?'required':''} ${t==='number'?'min="0" step="1"':''} maxlength="1000">`}</label>`).join('');
 $('editDialog').showModal();
}
function editLedger(id){openEdit('ledger',id);}
function editDistribution(id){openEdit('distribution',id);}
function closeEdit(){state.editDraft=null;persist();$('editDialog').close();}
$('editDialog').addEventListener('cancel',()=>{state.editDraft=null;persist();});
$('editForm').addEventListener('input',()=>{state.editDraft={type:editType,id:editId,data:Object.fromEntries(new FormData($('editForm')))};persist();});
$('editForm').addEventListener('submit',e=>{
 e.preventDefault();const d=safeRow({id:editId||uid(),...Object.fromEntries(new FormData(e.currentTarget))});
 if(editType==='ledger'&&d.code&&state.ledger.some(x=>x.id!==d.id&&normCode(x.code)===normCode(d.code))){toast('这个标准代号已存在，请编辑原规范。',true);return;}
 const i=state[editType].findIndex(x=>x.id===editId);if(i>=0)state[editType][i]=d;else state[editType].push(d);state.editDraft=null;if(!persist())return;$('editDialog').close();render();toast('已保存');
});
function renderDistribution(){
 $('distributionBody').innerHTML=state.distribution.map((d,i)=>`<tr><td>${i+1}</td>${['code','name','publisher','sender','receiver','sendDate','returner','returnDate','remark'].map(k=>`<td>${esc(d[k])}</td>`).join('')}<td><div class="row-actions"><button class="small" onclick="editDistribution('${d.id}')">编辑</button><button class="small danger" onclick="deleteRow('distribution','${d.id}')">删除</button></div></td></tr>`).join('')||'<tr><td colspan="11" class="empty">暂无发放记录。</td></tr>';
}
function renderReminder(){
 const dates=new Map();for(const r of state.records)if(r.status&&r.date&&(!dates.get(normCode(r.code))||r.date>dates.get(normCode(r.code))))dates.set(normCode(r.code),r.date);
 let never=0,expired=0;for(const d of state.ledger){const date=dates.get(normCode(d.code));if(!date)never++;else if((Date.parse(today())-Date.parse(date))/86400000>=state.settings.cycleDays)expired++;}
 $('reminder').textContent=state.ledger.length?`共 ${state.ledger.length} 条规范，${never} 条无带日期的查新记录，${expired} 条达到 ${state.settings.cycleDays} 天查新周期。`:'首次使用：导入现有Excel，试验室名称会从表头自动带入。';
}
function beginCheck(all=false){
 if(queryRunning)return toast('请先停止联网查询。',true);
 const rows=all?state.ledger:state.ledger.filter(d=>selectedLedger.has(d.id));if(!rows.length)return toast('请先选择需要查新的规范。',true);
 if(state.session.length&&!confirm('本次查新列表已有数据，是否替换？尚未保存到记录的查新结论将被替换。'))return;
 state.session=rows.map(d=>({...safeRow(d,true),id:uid(),ledgerId:d.id,status:'',newCode:'',newName:'',newInfo:'',remark:'',sourceUrl:'',suggestion:null}));state.sessionDate=today();$('checkDate').value=state.sessionDate;persist();tab('check');
}
function clearSession(){if(queryRunning)return toast('请先停止查询。',true);if(!confirm('清除当前待查列表？已保存的查新记录不受影响。'))return;state.session=[];persist();renderChecks();}
function safeUrl(value){try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return '';}}
function sourceLink(url,label){const u=safeUrl(url);return u?`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:'';}
function searchUrl(code){return 'https://www.csres.com/s.jsp?keyword='+encodeURIComponent(code)+'&pageNum=1';}
function renderChecks(){
 $('checkCount').textContent=`${state.session.filter(d=>d.status).length} / ${state.session.length} 条已确认`;
 $('checkList').innerHTML=state.session.map(d=>{
  const s=d.suggestion;let suggestion='';if(s){const label=STATUSES[s.status]||'待核实';suggestion=`<div class="suggestion">联网参考：${esc(label)} ${esc(s.message||'')} ${sourceLink(s.sourceUrl,'查看来源')} ${Object.hasOwn(STATUSES,s.status)?`<button class="small" onclick="adoptSuggestion('${d.id}')">核实后采用此结果</button>`:''}</div>`;}
  return `<article class="check-item"><h3>${esc(d.code)}　${esc(d.name)}</h3><div class="toolbar">${sourceLink(searchUrl(d.code),'工标网手动查询')}<button class="small" onclick="queryOne('${d.id}')" ${queryRunning?'disabled':''}>联网查询本条</button>${d.status==='updated'?`<button class="small" onclick="updateLedger('${d.id}','session')">更新到台账</button>`:''}</div>${suggestion}<div class="check-grid"><label>核实结论<select onchange="sessionField('${d.id}','status',this.value)"><option value="">待核实</option>${Object.entries(STATUSES).map(([v,t])=>`<option value="${v}" ${d.status===v?'selected':''}>${t}</option>`).join('')}</select></label><label>新标准代号<input value="${esc(d.newCode)}" oninput="sessionField('${d.id}','newCode',this.value)"></label><label class="wide">新标准名称<input value="${esc(d.newName)}" oninput="sessionField('${d.id}','newName',this.value)"></label><label>新标准发布日期<input type="date" value="${esc(d.newPubDate)}" oninput="sessionField('${d.id}','newPubDate',this.value)"></label><label>新标准实施日期<input type="date" value="${esc(d.newImpDate)}" oninput="sessionField('${d.id}','newImpDate',this.value)"></label><label class="wide">核实来源网址<input type="url" value="${esc(d.sourceUrl)}" oninput="sessionField('${d.id}','sourceUrl',this.value)"></label><label class="full">备注<input value="${esc(d.remark)}" maxlength="5000" oninput="sessionField('${d.id}','remark',this.value)"></label></div></article>`;
 }).join('')||'<div class="empty">从规范台账中选择规范，或将全部规范加入查新。</div>';
}
function sessionField(id,key,value){const d=state.session.find(v=>v.id===id);if(!d)return;d[key]=value;if(key==='newCode'||key==='newName')d.newInfo='';if(key==='status'&&value!=='updated'){d.newCode='';d.newName='';d.newInfo='';d.newPubDate='';d.newImpDate='';}persist();if(key==='status')renderChecks();}
function saveChecks(){
 if(queryRunning)return toast('查询中，请先停止或等待完成。',true);
 if(!$('checkDate').value)return toast('请填写查新日期。',true);
 const done=state.session.filter(d=>d.status);if(!done.length)return toast('请先核实并选择结论。',true);
 for(const d of done)if(d.status==='updated'&&!d.newCode&&!d.newInfo)return toast(d.code+' 的新标准代号尚未填写。',true);
 const date=$('checkDate').value;
 const duplicates=done.filter(d=>state.records.some(r=>normCode(r.code)===normCode(d.code)&&r.date===date&&r.labName===state.settings.labName));
 if(duplicates.length&&!confirm(`同一试验室同一天已有 ${duplicates.length} 条相同标准的查新记录，是否覆盖这些记录？`))return;
 for(const d of done){const i=state.records.findIndex(r=>normCode(r.code)===normCode(d.code)&&r.date===date&&r.labName===state.settings.labName);const r=safeRow({...d,id:i>=0?state.records[i].id:uid(),date,labName:state.settings.labName},true);if(i>=0)state.records[i]=r;else state.records.push(r);}
 state.session=state.session.filter(d=>!d.status);persist();render();toast(`已保存 ${done.length} 条，${state.session.length} 条待核实项保留。`);
}
function updateLedger(id,type){
 const d=state[type].find(v=>v.id===id);
 if(!d||!['obsolete','updated'].includes(d.status))return;
 if(queryRunning)return toast('请在查询结束后更新台账。',true);
 if(!text(d.newCode)||!text(d.newName)||batchCode(d.newCode)===batchCode(d.code)){
  if(type==='session'){
   editCheck(id);
   $('reviewError').textContent='请填写不同于原编号的新标准编号和名称，保存后再更新台账。';
   $('checkEditContent').querySelector('[name="'+(!text(d.newCode)?'newCode':'newName')+'"]').focus();
  }else toast('请先核对新标准编号和名称。',true);
  return;
 }
 const rows=state.ledger.filter(v=>batchCode(v.code)===batchCode(d.code));
 const old=rows.find(v=>v.id===d.ledgerId)||(!d.ledgerId&&rows.length===1?rows[0]:null);
 if(!old)return toast('原台账行已变化或有同编号记录，请在规范台账中核对。',true);
 if(state.ledger.some(v=>v.id!==old.id&&batchCode(v.code)===batchCode(d.newCode)))return toast('新标准已在台账中，请手动整理，避免重复。',true);
 if(!confirm('确认已购买并更新这条台账？\n原标准：'+old.code+' '+old.name+'\n新标准：'+d.newCode+' '+d.newName+
  (d.newImpDate?'\n实施日期：'+d.newImpDate:'')+(d.nameMismatch?'\n原名称与来源不一致，请先确认编号。':'')+'\n历史查新记录保留原编号。'))return;
 const previous={...old};
 Object.assign(old,{code:d.newCode,name:d.newName,pubDate:d.newPubDate||'',impDate:d.newImpDate||''});
 if(!persist()){Object.assign(old,previous);return toast('保存失败，未更新台账。',true);}
 renderLedger();renderChecks();toast('台账已更新，原查新记录保留。');
}
function getApi(){let base=$('apiBase').value.trim().replace(/\/+$/,'');if(!base){if(!['http:','https:'].includes(location.protocol))throw Error('请在设置里填写查询服务地址，或先使用手动查询。');return location.origin;}const u=new URL(base);if(u.username||u.password||u.search||u.hash)throw Error('服务地址不能含账号、参数或锚点。');if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw Error('外部查询服务需要使用HTTPS地址。');return base;}
function saveApi(){try{const base=$('apiBase').value.trim();if(base)getApi();state.settings.apiBase=base;persist();}catch(e){toast(e.message,true);}}
function saveToken(){try{sessionStorage.setItem(KEY+'-token',$('apiToken').value);}catch{}}
async function requestApi(endpoint,body,signal){const base=getApi(),h={'Accept':'application/json'};if($('apiToken').value)h.Authorization='Bearer '+$('apiToken').value;if(body)h['Content-Type']='application/json';const r=await fetch(base+endpoint,{method:body?'POST':'GET',headers:h,body:body?JSON.stringify(body):undefined,signal,credentials:'omit'});if(!r.ok)throw Error(r.status===401?'访问口令不正确或尚未填写。':r.status===429?'服务繁忙，请稍后再试。':`服务返回 ${r.status}`);const d=await r.json();if(d.error)throw Error(d.error);return d;}
async function testService(){const c=new AbortController(),timer=setTimeout(()=>c.abort(),10000);$('serviceStatus').textContent='正在连接…';try{const r=await requestApi('/api/health',null,c.signal);if(r.service!=='norm-search-v2')throw Error('不是本模块的查询服务。');saveApi();$('serviceStatus').textContent='连接成功。可回到批量查新进行查询。';}catch(e){$('serviceStatus').textContent='连接失败：'+(e.name==='AbortError'?'连接超时':e.message);}finally{clearTimeout(timer);}}
async function lookup(d){queryController=new AbortController();const timer=setTimeout(()=>queryController.abort(),45000);try{const r=await requestApi('/api/search',{code:d.code,name:d.name},queryController.signal);d.suggestion={status:Object.hasOwn(STATUSES,r.status)?r.status:'',sourceUrl:safeUrl(r.sourceUrl),message:text(r.message||r.error),newCode:text(r.newCode),newName:text(r.newName),newPubDate:dateText(r.newPubDate),newImpDate:dateText(r.newImpDate)};}catch(e){d.suggestion={status:'',message:queryStop?'已停止，仍待核实':e.name==='AbortError'?'查询超时，仍待核实':e.message};}finally{clearTimeout(timer);queryController=null;persist();renderChecks();}}
function queryUI(on){queryRunning=on;$('autoCheck').disabled=on;$('stopCheck').hidden=!on;renderChecks();}
async function queryOne(id){if(queryRunning)return;try{getApi();}catch(e){tab('settings');return toast(e.message,true);}const d=state.session.find(r=>r.id===id);if(!d)return;queryStop=false;queryUI(true);try{await lookup(d);}finally{queryUI(false);}}
async function runCheck(){if(queryRunning)return;const rows=state.session.filter(d=>!d.status);if(!rows.length)return toast('没有待核实项目。');try{getApi();}catch(e){tab('settings');return toast(e.message,true);}if(!confirm(`将 ${rows.length} 条标准的编号、名称发送到配置的查询服务，开始联网查询？`))return;queryStop=false;queryUI(true);let done=0;try{for(const d of rows){if(queryStop)break;$('queryProgress').textContent=`正在查询 ${++done}/${rows.length}：${d.code}`;await lookup(d);}}finally{queryUI(false);$('queryProgress').textContent=queryStop?'已停止，已取得的参考结果保留。':'查询结束，请核实并确认结果。';}}
function stopCheck(){queryStop=true;queryController?.abort();}
function adoptSuggestion(id){const d=state.session.find(v=>v.id===id),s=d?.suggestion;if(!s||!Object.hasOwn(STATUSES,s.status))return;d.status=s.status;d.sourceUrl=s.sourceUrl;d.newCode=s.newCode;d.newName=s.newName;d.newPubDate=s.newPubDate;d.newImpDate=s.newImpDate;d.remark=d.remark||'人工核实联网查询结果';persist();renderChecks();}
function setCycle(v){const n=Number(v);if(!Number.isInteger(n)||n<1||n>3650){$('cycleDays').value=state.settings.cycleDays;return toast('查新周期应为1～3650天。',true);}state.settings.cycleDays=n;persist();renderReminder();}
function plan(kind,rows){return {kind,rows,labName:state.settings.labName,includeSource:state.settings.exportSource};}
function writeExcel(plans,name){if(!state.settings.labName&&!confirm('试验室名称未填写，是否按空白名称导出？'))return;saveBlob(makeNormWorkbook(plans),name+'.xlsx');}
function exportLedger(){const selected=state.ledger.filter(d=>selectedLedger.has(d.id));writeExcel([plan('ledger',selected.length?selected:ledgerFiltered())],'标准、规范一览表');}
function exportRecords(){const selected=state.records.filter(d=>selectedRecords.has(d.id)),rows=selected.length?selected:recordFiltered();if(!rows.length)return toast('当前没有可导出的记录。',true);writeExcel([plan('records',rows)],'规范查新记录_'+today());}
function exportDistribution(){writeExcel([plan('distribution',state.distribution)],'标准、规范发放台账');}
function exportAll(){writeExcel([plan('ledger',state.ledger),plan('records',state.records)],'标准规范一览表及查新记录_'+today());}
function downloadTemplate(){saveBlob(makeNormWorkbook([plan('ledger',[]),plan('records',[])]),'标准规范与查新记录_空白模板.xlsx');}
function printCurrent(name){document.querySelectorAll('.panel').forEach(p=>p.classList.remove('printing'));$(name).classList.add('printing');let title=$(name).querySelector('.print-title');if(!title){title=document.createElement('p');title.className='print-title';$(name).prepend(title);}title.textContent='试验室名称：'+state.settings.labName;window.print();}
function backup(){saveBlob(new Blob([JSON.stringify({...state,exportedAt:new Date().toISOString()},null,2)],{type:'application/json'}),'规范查新备份_'+today()+'.json');}
async function restoreBackup(file){
 if(!file)return;if(file.size>20*1024*1024)return toast('备份文件过大（最多20MB）。',true);
 try{let raw=JSON.parse(await file.text());if(Array.isArray(raw))raw={ledger:raw};if(!['ledger','standardsLedger','records','checkRecords','distributionLedger'].some(k=>Array.isArray(raw[k])))throw Error('未识别到规范台账或查新记录。');const restored=normalizeState(raw);if(!confirm(`恢复 ${restored.ledger.length} 条规范、${restored.records.length} 条查新记录，将替换本机数据。请确认已备份当前数据。`))return;state=restored;loadError='';selectedLedger.clear();selectedRecords.clear();persist();initInputs();render();toast('备份已恢复。');}catch(e){toast('恢复失败：'+e.message,true);}
}
function clearData(){if(!confirm('确定清空本机全部台账、记录与设置？'))return;if(!confirm('请确认已下载备份。没有备份将无法恢复。'))return;stopCheck();state=fresh();loadError='';selectedLedger.clear();selectedRecords.clear();persist();initInputs();render();toast('本机数据已清空；可用先前备份恢复。');}
function dateText(v,date1904=false){if(v===''||v==null)return '';if(v instanceof Date)return `${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,'0')}-${String(v.getDate()).padStart(2,'0')}`;if(typeof v==='number'){const d=XLSX.SSF.parse_date_code(v,{date1904});return d?`${d.y}-${String(d.m).padStart(2,'0')}-${String(d.d).padStart(2,'0')}`:'';}const m=String(v).trim().match(/^(\d{4})[年/.-](\d{1,2})[月/.-](\d{1,2})/);return m?`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`:'';}
function cleanHeader(v){return text(v).replace(/[\s、，,（()）]/g,'');}
function parseWorkbook(w){
 const result={ledger:[],records:[],distribution:[],labName:'',sheets:[],warnings:[]},date1904=!!w.Workbook?.WBProps?.date1904;
 for(const name of w.SheetNames){
  const s=w.Sheets[name];if(!s['!ref'])continue;const range=XLSX.utils.decode_range(s['!ref']);if(range.e.r>20000||range.e.c>200)throw Error('表格范围过大，请仅保留规范台账内容后导入。');
  const rows=XLSX.utils.sheet_to_json(s,{header:1,raw:true,defval:'',blankrows:true});
  const headerDate=[...rows.slice(0,12),...rows.filter(row=>text(row[0]).startsWith('编制：'))].flat().map(text).join(' ').match(/查新日期[：:]\s*(\d{4}-\d{2}-\d{2})/)?.[1]||'';
  for(const row of rows.slice(0,12))for(let c=0;c<row.length;c++){const value=text(row[c]),m=value.match(/试验室名称\s*[:：]\s*(.*)/);if(m){const lab=(m[1]||text(row[c+1])).replace(/\s*第\s*\d*\s*页.*$/,'').trim();if(lab){if(result.labName&&result.labName!==lab&&!result.warnings.includes('不同工作表的试验室名称不一致，请导入后核对。'))result.warnings.push('不同工作表的试验室名称不一致，请导入后核对。');else result.labName=lab;}}}
  let header=-1,map={};for(let r=0;r<Math.min(rows.length,20);r++){
   const h=rows[r].map(cleanHeader);const code=h.findIndex(v=>['标准代号','标准编号','标准规范规程代码'].includes(v)),nm=h.findIndex(v=>['标准名称','标准规范规程名称'].includes(v));
   if(nm>=0){header=r;map={code,name:nm};for(const [key,aliases] of Object.entries({copies:['份数'],ctrlNo:['受控编号'],pubDate:['发布日期'],impDate:['实施日期'],remark:['备注'],valid:['现行有效'],obsolete:['作废'],other:['其他'],newInfo:['新的或正确的标准编号标准名称','新的或正确的标准编号/名称'],date:['查新日期'],publisher:['出版单位'],sender:['发放人'],receiver:['领用人'],sendDate:['发放日期'],returner:['回收人'],returnDate:['回收日期']}))map[key]=h.findIndex(v=>aliases.includes(v));break;}
  }
  if(header<0)continue;
  const type=map.valid>=0||map.obsolete>=0?'records':map.receiver>=0?'distribution':'ledger';result.sheets.push(type);
  for(const row of rows.slice(header+1)){
   const code=text(row[map.code]),nameValue=text(row[map.name]);if(!nameValue||['标准代号','标准编号'].includes(code)||(!code&&['标准名称','标准规范规程名称'].includes(cleanHeader(nameValue)))||(!code&&(type==='distribution'||/^(?:编制|审核|试验室名称|查新日期)[：:]/.test(nameValue))))continue;
   let d={id:uid(),code,name:nameValue};for(const [k,c] of Object.entries(map))if(!['code','name'].includes(k)&&c>=0)d[k]=row[c];
   for(const k of ['pubDate','impDate','sendDate','returnDate','date'])d[k]=dateText(d[k],date1904);
   if(type==='records'){
    const marked=v=>{const t=text(v);return !!t&&!['-','—','/','0','否','N','n'].includes(t);};
    const count=[d.valid,d.obsolete,d.other].filter(marked).length;
    d.status=marked(d.obsolete)?(text(d.newInfo)?'updated':'obsolete'):marked(d.valid)?'valid':text(d.other)==='待核实'?'':marked(d.other)?(text(d.newInfo)?'updated':'other'):'';
    if(count>1&&!(marked(d.obsolete)&&marked(d.other)&&text(d.newInfo))){d.status='';d.remark=[d.remark,'原表状态标记冲突，待核实'].filter(Boolean).join('；');}
    d.date=d.date||headerDate||(text(d.remark).match(/查新日期[：:]\s*(\d{4}-\d{2}-\d{2})/)?.[1]||'');
    d.labName=result.labName;d=safeRow(d,true);
   }else d=safeRow(d);
   result[type].push(d);
  }
 }
 if(!result.sheets.length)throw Error('未识别表头。请包含标准名称列，建议同时填写标准代号或标准编号。');
 if(result.ledger.length>10000||result.records.length>10000)throw Error('单次最多导入10000条记录。');
 return result;
}
function openImport(){pendingImport=null;$('excelFile').value='';$('importPreview').textContent='';$('confirmImport').disabled=true;$('importDialog').showModal();}
async function previewImport(file){pendingImport=null;$('confirmImport').disabled=true;if(!file)return;if(file.size>10*1024*1024)return $('importPreview').textContent='文件不能超过10MB。';$('importPreview').textContent='正在读取…';try{const w=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false,cellFormula:false,cellHTML:false});pendingImport=parseWorkbook(w);$('importPreview').textContent=`识别到：规范 ${pendingImport.ledger.length} 条，查新记录 ${pendingImport.records.length} 条，发放记录 ${pendingImport.distribution.length} 条。试验室：${pendingImport.labName||'未识别，保留当前填写内容'}。${pendingImport.warnings.join(' ')}`;$('confirmImport').disabled=false;}catch(e){$('importPreview').textContent='无法导入：'+e.message;}}
function confirmImport(){
 const p=pendingImport;if(!p)return;const replace=$('importMode').value==='replace';
 if(!confirm(replace?'将替换Excel中对应的本机台账/记录，其他类别不变。请确认已备份当前数据。':'将合并导入，相同标准代号的台账内容会更新，是否继续？'))return;
 for(const type of new Set(p.sheets)){
  if(type==='records')for(const d of p.records){d.date=d.date||$('importDate').value;d.labName=p.labName||state.settings.labName;}
  if(replace)state[type]=[];
  for(const d of p[type]){
   const i=type==='ledger'?state.ledger.findIndex(v=>normCode(v.code)===normCode(d.code)):type==='records'?state.records.findIndex(v=>normCode(v.code)===normCode(d.code)&&v.date===d.date&&v.labName===d.labName):-1;
   if(i>=0)state[type][i]={...d,id:state[type][i].id};else state[type].push({...d});
  }
 }
 if(p.labName)state.settings.labName=p.labName;selectedLedger.clear();selectedRecords.clear();persist();initInputs();render();$('importDialog').close();pendingImport=null;toast('已导入。原表没有查新日期的记录保持空白，不会默认为今天。');
}
function initInputs(){$('labName').value=state.settings.labName;$('cycleDays').value=state.settings.cycleDays;$('apiBase').value=state.settings.apiBase;$('exportSource').checked=state.settings.exportSource;$('checkDate').value=state.sessionDate;try{$('apiToken').value=sessionStorage.getItem(KEY+'-token')||'';}catch{} }
window.addEventListener('pagehide',persist);document.addEventListener('visibilitychange',()=>{if(document.hidden)persist();});
window.addEventListener('beforeunload',()=>{persist();});
// Batch-based workflow. Declarations override the v2 migration-compatible core.
function fresh(){return {version:4,settings:{labName:'',cycleDays:180,apiBase:'',exportSource:false,preparedBy:'',reviewedBy:'',ledgerDate:today()},ledger:[],records:[],batches:[],session:[],distribution:[],sessionDate:today(),sessionId:'',sessionLabName:'',editDraft:null};}
function normalizeState(raw){
 const n=fresh(),s=raw.settings||{};
 n.settings={labName:text(s.labName).slice(0,300),cycleDays:Math.max(1,Math.min(3650,Number(s.cycleDays||s.checkCycleDays)||180)),apiBase:text(s.apiBase),exportSource:!!s.exportSource,preparedBy:text(s.preparedBy).slice(0,12),reviewedBy:text(s.reviewedBy).slice(0,12),ledgerDate:dateText(s.ledgerDate)||today()};
 n.ledger=(raw.ledger||raw.standardsLedger||[]).map(d=>safeRow(d));
 n.distribution=raw.distribution||raw.distributionLedger||[];
 n.records=raw.records||raw.checkRecords||[]; // Legacy rows retained for lossless backup.
 if(Array.isArray(raw.batches))n.batches=raw.batches.map(b=>({...b,id:safeRow(b).id,rows:(b.rows||[]).map(d=>checkRow(d))}));
 else{
  const groups=new Map();
  for(const d of n.records){
   if(d.results){n.batches.push({id:safeRow(d).id,date:dateText(d.checkDate),labName:d.labName||n.settings.labName,rows:d.results.map(v=>checkRow({...v,status:v.status||(v.valid?'valid':v.obsolete?'obsolete':'')})),createdAt:d.createdAt||'',legacy:true});continue;}
   const date=dateText(d.date||d.checkDate),lab=d.labName||n.settings.labName,key=date+'|'+lab;
   if(!groups.has(key))groups.set(key,{id:uid(),date,labName:lab,rows:[],legacy:true});groups.get(key).rows.push(checkRow(d));
  }
  n.batches.push(...groups.values());
  n.migrationNote=groups.size?'旧版散存记录按“日期＋试验室”整理为整份记录；旧版未保存批次信息，同日多次无法自动区分。':'';
 }
 n.migrationNote=n.migrationNote||raw.migrationNote||'';
 n.session=(raw.session||raw.checkSession||[]).map(d=>({...checkRow(d),ledgerId:d.ledgerId||n.ledger[d.ledgerIdx]?.id||n.ledger.find(v=>normCode(v.code)===normCode(d.code))?.id}));
 n.sessionDate=dateText(raw.sessionDate)||today();n.sessionId=raw.sessionId||'';n.sessionLabName=raw.sessionLabName??n.settings.labName;
 if(raw.editDraft?.type==='ledger')n.editDraft=raw.editDraft;
 return n;
}
function checkRow(d){return {...safeRow(d,true),ledgerId:text(d.ledgerId),byTitle:!!d.byTitle,upcoming:!!d.upcoming,clauseNote:text(d.clauseNote),clauseUrl:safeUrl(d.clauseUrl),evidenceVersion:text(d.evidenceVersion),validUntil:text(d.validUntil),verifiedAt:text(d.verifiedAt),attemptedAt:text(d.attemptedAt),matchedName:text(d.matchedName),matchedCode:text(d.matchedCode),fromCache:!!d.fromCache,manual:!!d.manual,reference:text(d.reference),suggestion:d.suggestion||null,candidates:Array.isArray(d.candidates)?d.candidates:[],message:text(d.message),nameCheck:text(d.nameCheck),newSourceUrl:safeUrl(d.newSourceUrl),sourceName:text(d.sourceName),sourceRestricted:!!d.sourceRestricted,connectionBlocked:!!d.connectionBlocked,nameMismatch:!!d.nameMismatch};}
function render(){renderLedger();renderRecords();renderChecks();renderReminder();}
function setLab(v){state.settings.labName=v;persist();$('labDisplay').textContent=v?'试验室：'+v:'试验室名称可在设置中填写';}
function renderLedger(){const rows=ledgerFiltered();$('ledgerCount').textContent=`共 ${state.ledger.length} 条`; $('labDisplay').textContent=state.settings.labName?'试验室：'+state.settings.labName:'试验室名称可在设置中填写';
 $('ledgerBody').innerHTML=rows.map((d,i)=>`<tr><td>${i+1}</td>${['code','name','copies','ctrlNo','pubDate','impDate','remark'].map(k=>`<td>${esc(d[k])}</td>`).join('')}<td><div class="row-actions"><button onclick="editLedger('${d.id}')">编辑</button><button class="danger" onclick="deleteRow('ledger','${d.id}')">删除</button></div></td></tr>`).join('')||'<tr><td colspan="9" class="empty">暂无规范，请导入Excel或添加规范。</td></tr>';
}
function renderRecords(){const m=$('recordMonth').value,rows=state.batches.filter(b=>!m||(b.date||'').startsWith(m)).slice().reverse();$('recordsCount').textContent=`共 ${rows.length} 份`;
 $('recordsList').innerHTML=rows.map(b=>`<div class="history-row"><div><h3>${esc(b.date||'日期未填写')} 查新记录${b.legacy?'（旧记录整理）':''}</h3><p>${b.rows.filter(d=>d.status).length} / ${b.rows.length} 条已查明　${esc(b.labName)}</p></div><div class="toolbar"><button onclick="viewBatch('${b.id}')">查看</button><button onclick="exportBatch('${b.id}')">导出</button><button onclick="printBatch('${b.id}')">打印</button><button class="danger" onclick="deleteBatch('${b.id}')">删除</button></div></div>`).join('')||'<div class="empty">暂无查新记录。</div>';
 $('migrationNote').textContent=state.migrationNote||'';
}
function renderReminder(){const dates=state.batches.map(b=>b.date).filter(Boolean).sort(),last=dates.at(-1);$('reminder').textContent=last?`最近查新：${last}；查新周期：${state.settings.cycleDays}天。${(Date.parse(today())-Date.parse(last))/86400000>=state.settings.cycleDays?'已达到查新周期。':''}`:'首次使用：导入现有Excel，试验室名称会从表头自动带入。';}
function nameTarget(d){
 if(!d.nameMismatch||!d.matchedName||!d.status||!d.ledgerId||!d.code||!safeUrl(d.sourceUrl)||
    batchCode(d.matchedCode)!==batchCode(d.code))return null;
 return state.ledger.find(row=>row.id===d.ledgerId&&batchCode(row.code)===batchCode(d.code));
}
function updateLedgerName(id){
 if(queryRunning)return toast('请在查新结束后更新名称。',true);
 const d=state.session.find(r=>r.id===id),row=d&&nameTarget(d);
 if(!row||row.name!==d.name)return toast('原台账行已变化，请重新核对。',true);
 const before=row.name;
 row.name=d.matchedName;
 if(!persist()){row.name=before;return toast('保存失败，未更新名称。',true);}
 renderLedger();renderChecks();toast('已更新这条台账的名称，原查新记录保留。');
}
function nameCell(d){
 if(!d.nameMismatch||!d.matchedName||!d.status)return esc(d.name);
 const updated=batchName(nameTarget(d)?.name)===batchName(d.matchedName);
 return esc(d.matchedName)+' <strong class="'+(updated?'valid':'name-error')+'">'+(updated?'名称已更新':'名称错误')+'</strong><div class="original-title">原填 '+esc(d.name)+'</div>';
}
function newEditionCell(d){
 if(d.byTitle&&!d.status&&d.candidates?.length===1){
  const c=d.candidates[0];
  return '<strong class="upcoming">同名候选，待核对</strong><br>'+esc(c.code+' '+c.name);
 }
 const title=esc(d.newInfo||[d.newCode,d.newName].filter(Boolean).join(' '));
 const dates=[d.newPubDate&&('发布 '+esc(d.newPubDate)),d.newImpDate&&('实施 '+esc(d.newImpDate))].filter(Boolean);
 return (d.upcoming?'<strong class="upcoming">已发布，尚未实施</strong><br>':'')+title+
  (title&&dates.length?'<div class="edition-dates">'+dates.join(' · ')+'</div>':'');
}
function correctionAction(d){
 const target=nameTarget(d);
 if(!target||target.name!==d.name)return '';
 return '<button class="correct-title" onclick="updateLedgerName(\''+d.id+'\')" '+(queryRunning?'disabled':'')+'>更新名称</button>';
}
function renderChecks(changed){const done=state.session.filter(d=>d.status).length;$('checkCount').textContent=`${done} / ${state.session.length} 条已查明`;$('progressFill').style.width=(state.session.length?done/state.session.length*100:0)+'%';
 const rowHTML=(d,i)=>`<tr><td>${i+1}</td><td>${esc(d.code)||'—'}${d.byTitle&&d.matchedCode&&batchCode(d.code)!==batchCode(d.matchedCode)?'<div class="found-code">按名称查到 '+esc(d.matchedCode)+'</div>':''}</td><td>${nameCell(d)}</td><td class="valid">${d.status==='valid'?'Y':''}</td><td class="obsolete">${['obsolete','updated'].includes(d.status)?'F':''}</td><td>${d.status==='other'?'其他':!d.status?'待核实':''}</td><td>${newEditionCell(d)}</td><td>${checkInfo(d)}</td><td><div class="row-actions"><button onclick="editCheck('${d.id}')">核对</button>${correctionAction(d)}${['updated','obsolete'].includes(d.status)?(d.ledgerId&&state.ledger.some(row=>row.id===d.ledgerId&&batchCode(row.code)===batchCode(d.newCode)&&batchCode(row.code)!==batchCode(d.code))?'<span class="valid">台账已更新</span>':`<button class="success" onclick="updateLedger('${d.id}','session')" ${queryRunning?'disabled':''}>已购买，更新台账</button>`):''}</div></td></tr>`;
 const list=$('checkList');
 if(changed&&list.rows?.length===state.session.length){
  const indices=changed.map(row=>state.session.indexOf(row)).filter(i=>i>=0);
  for(const i of indices){const previous=list.rows[i].dataset.shown;list.rows[i].outerHTML=rowHTML(state.session[i],i);list.rows[i].dataset.shown=previous;}
  window.filterNormRows?.(indices);return;
 }
 list.innerHTML=state.session.map(rowHTML).join('')||'<tr><td colspan="9" class="empty">点击“开始自动查新”，对台账全部规范进行本次查新。</td></tr>';
 window.filterNormRows?.();
}
const reviewFields=['status','newCode','newName','newPubDate','newImpDate','remark'];
function reviewDraft(){
 const form=$('checkEditContent');
 return Object.fromEntries(reviewFields.map(k=>[k,text(form.querySelector('[name="'+k+'"]').value)]));
}
function discardReview(){
 const d=state.session.find(v=>v.id===$('checkEditDialog').dataset.row);
 if(!d)return true;
 const patch=reviewDraft();
 return reviewFields.every(k=>patch[k]===text(d[k]))||confirm('核对内容尚未保存，确定放弃这些修改吗？');
}
function closeReview(){
 if(discardReview())$('checkEditDialog').close();
}
$('checkEditDialog').addEventListener('cancel',e=>{if(!discardReview())e.preventDefault();});
async function recheckReview(id){
 if(queryRunning||!discardReview())return;
 $('reviewSave').disabled=true;
 try{await queryOne(id);}
 finally{if($('checkEditDialog').open)editCheck(id);}
}
function saveReview(){
 const dialog=$('checkEditDialog'),d=state.session.find(v=>v.id===dialog.dataset.row);
 const warn=message=>{$('reviewError').textContent=message;};
 if(!d||queryRunning)return warn('请在查询结束后保存。');
 const patch=reviewDraft();
 if(patch.status&&!Object.hasOwn(STATUSES,patch.status))return warn('请选择有效结论。');
 for(const k of ['newPubDate','newImpDate']){
  if(patch[k]&&(!dateText(patch[k])||!Number.isFinite(Date.parse(patch[k]))||new Date(patch[k]).toISOString().slice(0,10)!==patch[k]))
   return warn('请按 YYYY-MM-DD 填写日期，未知日期可留空。');
 }
 const previous={...d},oldBatches=state.batches.slice();
 Object.assign(d,patch,{manual:true,upcoming:patch.status==='valid'&&!!patch.newCode&&!!patch.newImpDate&&patch.newImpDate>today(),nameCheck:'',message:'',sourceRestricted:false,connectionBlocked:false,
  sourceName:'人工核对',validUntil:'',verifiedAt:patch.status?new Date().toISOString():'',fromCache:false,attemptedAt:'',reference:''});
 if(patch.newCode||patch.newName||patch.newCode!==previous.newCode||patch.newName!==previous.newName)d.newInfo='';
 if(batchCode(previous.newCode)!==batchCode(d.newCode))d.newSourceUrl='';
 if(!snapshotBatch()){
  Object.assign(d,previous);state.batches=oldBatches;renderRecords();
  return warn('保存失败，请检查本机存储空间。核对内容仍保留在窗口中。');
 }
 dialog.close();renderChecks();toast('核对结果已保存至本次查新记录。');
}
function editCheck(id){const d=state.session.find(v=>v.id===id);if(!d)return;
 $('checkEditDialog').dataset.row=id;
 $('reviewSave').disabled=queryRunning;
 $('reviewError').textContent=queryRunning?'正在查新，结束后请重新打开核对。':'';
 $('checkEditContent').innerHTML=`<h3>${esc(d.code||d.matchedCode)} ${nameCell(d)}</h3><p class="hint">${checkInfo(d)}${d.status&&!d.validUntil&&d.status!=='other'&&d.message&&!d.nameMismatch&&!(d.sourceRestricted&&d.sourceName==='工标网')&&d.matchedName?'<br>'+esc(d.message):''}</p><div class="toolbar">${sourceLink(d.sourceUrl,'查看查询来源')}${sourceLink(d.newSourceUrl,'查看替代标准')}${sourceLink(searchUrl(d.code),'工标网查编号')}${sourceLink('http://www.csres.com/s.jsp?keyword='+encodeURIComponent(d.matchedName||d.name),'工标网查名称')}${sourceLink('https://www.ndls.org.cn/standard/index?keyword='+encodeURIComponent((d.matchedCode||d.code||d.name).normalize('NFKC').replace(/\s*:\s*/g,':')),'国家数字标准馆')}${sourceLink('https://www.kscecs.com/homePage/firstPage.action','中国建筑出版在线 · 标准检索')}<button onclick="recheckReview('${id}')" ${queryRunning?'disabled':''}>重新联网查询</button></div><div class="form-grid"><label>结论<select name="status" ${queryRunning?'disabled':''}><option value="">待核实</option>${Object.entries(STATUSES).map(([v,t])=>`<option value="${v}" ${v===d.status?'selected':''}>${t}</option>`).join('')}</select></label>${[['newCode','新标准编号'],['newName','新标准名称'],['newPubDate','新标准发布日期'],['newImpDate','新标准实施日期'],['remark','备注']].map(([k,t])=>`<label>${t}<input name="${k}" maxlength="${k==='remark'?5000:1000}" type="${k.endsWith('Date')?'date':'text'}" value="${esc(d[k])}" ${queryRunning?'disabled':''}></label>`).join('')}</div>${d.candidates?.length?'<details><summary>名称检索候选（不自动视为替代标准）</summary>'+d.candidates.map(c=>`<p>${sourceLink(c.sourceUrl,c.code+' '+c.name)}</p>`).join('')+'</details>':''}`;
 if(!$('checkEditDialog').open)$('checkEditDialog').showModal();
}
function searchUrl(code){return 'http://www.csres.com/s.jsp?keyword='+encodeURIComponent(code)+'&pageNum=1';}
function newSession(){if(queryRunning){toast('请先停止查询。',true);return false;}if(!state.ledger.length){toast('请先导入规范台账。',true);return false;}if(state.session.length&&!confirm('开始新一份查新？当前进度会先保存到历史记录。'))return false;if(state.session.length)snapshotBatch();
 state.sessionId=uid();state.sessionDate=today();state.sessionLabName=state.settings.labName;state.session=state.ledger.map(d=>({...safeRow(d,true),id:uid(),ledgerId:d.id,status:'',newCode:'',newName:'',newInfo:'',remark:'',sourceUrl:'',message:'',suggestion:null}));$('checkDate').value=state.sessionDate;persist();tab('check');return true;
}
function newManualCheck(){if(newSession())snapshotBatch();}
async function startAutoCheck(){try{getApi();}catch(e){$('settingsDialog').showModal();toast(e.message,true);return;}if(newSession())await runCheck();}
function snapshotBatch(){if(!state.session.length)return;state.sessionId=state.sessionId||uid();state.sessionDate=$('checkDate').value||state.sessionDate;const i=state.batches.findIndex(b=>b.id===state.sessionId),previous=state.batches[i];const b={id:state.sessionId,date:state.sessionDate,labName:state.sessionLabName||state.settings.labName,createdAt:previous?.createdAt||new Date().toISOString(),rows:state.session.map(d=>checkRow(d))};if(i>=0)state.batches[i]=b;else state.batches.push(b);const saved=persist();renderRecords();renderReminder();return saved;}
function saveChecks(){if(!state.session.length)return toast('没有待保存的查新内容。',true);if(!$('checkDate').value)return toast('请填写查新日期。',true);if(!snapshotBatch())return toast('保存失败，请先导出查新记录并检查本机空间。',true);toast(`本次 ${state.session.length} 条规范已保存为一份查新记录。`);}
function viewBatch(id){if(queryRunning)return toast('请先停止联网查询。',true);const b=state.batches.find(v=>v.id===id);if(!b)return;if(state.session.length&&state.sessionId!==id)snapshotBatch();state.sessionId=id;state.sessionDate=b.date;state.sessionLabName=b.labName;state.session=b.rows.map(d=>checkRow(d));$('checkDate').value=b.date;persist();tab('check');}
function deleteBatch(id){if(queryRunning&&state.sessionId===id)return toast('请先停止查询。',true);if(!confirm('删除这整份查新记录？删除后不能撤销。'))return;state.batches=state.batches.filter(b=>b.id!==id);if(state.sessionId===id){state.session=[];state.sessionId='';}persist();render();toast('已删除该份查新记录。');}
function logQuery(message,phase=''){const box=$('queryLog'),p=document.createElement('p');if(box.querySelector('.hint'))box.innerHTML='';p.className=phase;p.textContent=new Date().toLocaleTimeString('zh-CN',{hour12:false})+'　'+message;box.append(p);while(box.children.length>250)box.firstElementChild.remove();box.scrollTop=box.scrollHeight;}
async function streamLookup(d,signal){const headers={'Accept':'application/x-ndjson','Content-Type':'application/json'};if($('apiToken').value)headers.Authorization='Bearer '+$('apiToken').value;const response=await fetch(getApi()+'/api/search',{method:'POST',headers,body:JSON.stringify({code:d.code,name:d.name,stream:true,runId:d.runId,skipCsres:d.skipCsres}),signal,credentials:'omit'});if(!response.ok)throw Error('查询服务返回 '+response.status);if(!response.headers.get('content-type')?.includes('ndjson'))return await response.json();
 const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',result;
 const consume=line=>{if(!line.trim())return;const event=JSON.parse(line);if(event.type==='progress'){if(event.phase==='restricted'&&activeRun?.id===d.runId)activeRun.restricted=true;logQuery(event.message,event.phase);}else if(event.type==='result')result=event.result;else if(event.type==='error')throw Error(event.message);};
 while(true){const {value,done}=await reader.read();buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});let end;while((end=buffer.indexOf('\n'))>=0){consume(buffer.slice(0,end));buffer=buffer.slice(end+1);}if(done)break;}consume(buffer);if(!result)throw Error('查询连接中断，尚未取得最终结论');return result;
}
// A run ends on completion or explicit stop. A user-initiated retry starts a new run.
const batchCode=s=>normCode(String(s||'').normalize('NFKC')).replace(/：/g,':')
 .replace(/-(\d{2})$/,(_,y)=>'-'+(Number(y)>=30?'19':'20')+y);
const batchName=s=>text(s).replace(/[（(]附条文说明[）)]/g,'').replace(/[\s《》〈〉:：、，,。.;；（）()—–-]/g,'').toLowerCase();
const CACHE_AGE=24*60*60*1000;
const EVIDENCE_VERSION='1.2.8';
const completeNumber=code=>/^[A-Z][A-Z0-9/:.-]*\d-(?:19|20)\d{2}$/.test(batchCode(code));
const lookupKey=d=>completeNumber(d.code)?batchCode(d.code):JSON.stringify([batchCode(d.code),batchName(d.name)]);
function needsSupplement(d){
 if(!d.status||d.manual||!d.verifiedAt||!d.evidenceVersion)return false;
 if(d.status==='valid'&&d.validUntil&&Date.now()>=Date.parse(d.validUntil+'T00:00:00+08:00'))return true;
 return (['obsolete','updated'].includes(d.status)||d.status==='valid'&&d.validUntil)&&(!d.newCode||!d.newName);
}
function recentEvidence(){
 const index=new Map();
 // Reuse only dated, unedited automatic observations, never imported or manual conclusions.
 for(const batch of state.batches){
  if(batch.imported||batch.legacy)continue;
  for(const d of batch.rows){
   const k=lookupKey(d),time=Date.parse(d.verifiedAt);
   if(!Number.isFinite(time)||time>Date.now()||time<=Date.parse(index.get(k)?.verifiedAt))continue;
   if(!['1.2.5',EVIDENCE_VERSION].includes(d.evidenceVersion)||needsSupplement(d))continue;
   const identified=completeNumber(d.code)?batchCode(d.matchedCode)===k:
    d.byTitle&&completeNumber(d.matchedCode)&&batchName(d.matchedName)===batchName(d.name);
   if(!d.sourceName||!safeUrl(d.sourceUrl)||!d.matchedName||!identified||
      !['valid','obsolete','updated'].includes(d.status)||d.manual)continue;
   index.set(k,d);
  }
 }
 return index;
}
function checkInfo(d){
 const lines=[];
 if(d.remark)lines.push(esc(d.remark));
 if(d.message&&(d.validUntil||!d.status||d.byTitle||needsSupplement(d)||d.status==='other'||!d.matchedName||d.sourceRestricted&&d.sourceName==='工标网'))lines.push(esc(d.message));
 if(d.newSourceUrl&&d.newSourceUrl!==d.sourceUrl)lines.push(sourceLink(d.newSourceUrl,'查看新版依据'));
 if(d.nameCheck==='原名称待核对')lines.push('原名称待核对');
 if(d.clauseNote)lines.push(esc(d.clauseNote)+' '+sourceLink(d.clauseUrl,'住建部公告附件 2'));
 if(d.sourceName)lines.push(sourceLink(d.sourceUrl,d.sourceName)||esc(d.sourceName));
 const time=d.verifiedAt||d.attemptedAt;
 if(time&&Number.isFinite(Date.parse(time)))lines.push((d.verifiedAt?(d.fromCache?'缓存 · 原核验 ':'核验 '):'尝试 ')+esc(new Date(time).toLocaleString('zh-CN',{hour12:false})));
 if(d.reference)lines.push(esc(d.reference));
 return lines.join('<br>');
}
function applyEvidence(row,r,fromCache,stale){
 const nameMismatch=!!(row.name&&r.matchedName&&batchCode(row.code)===batchCode(r.matchedCode)&&batchName(row.name)!==batchName(r.matchedName));
 const validStatus=Object.hasOwn(STATUSES,r.status)?r.status:'';
 const message=text(r.message);
 Object.assign(row,{
  status:validStatus,byTitle:!!r.byTitle,upcoming:!!r.upcoming,evidenceVersion:EVIDENCE_VERSION,validUntil:text(r.validUntil),matchedCode:text(r.matchedCode),matchedName:text(r.matchedName),
  nameMismatch,nameCheck:nameMismatch?'名称不一致':text(r.nameCheck),message,manual:false,
  clauseNote:text(r.clauseNote),clauseUrl:safeUrl(r.clauseUrl),
  sourceName:text(r.sourceName),sourceUrl:safeUrl(r.sourceUrl),newSourceUrl:safeUrl(r.newSourceUrl),
  newCode:text(r.newCode),newName:text(r.newName),newInfo:text(r.newInfo),newPubDate:dateText(r.newPubDate),newImpDate:dateText(r.newImpDate),
  verifiedAt:validStatus?text(r.verifiedAt):'',attemptedAt:validStatus?'':text(r.attemptedAt)||new Date().toISOString(),
  fromCache,sourceRestricted:!fromCache&&!!r.sourceRestricted,connectionBlocked:!!r.connectionBlocked,
  candidates:Array.isArray(r.candidates)?r.candidates:[],suggestion:null,
  reference:stale&&!validStatus?'仅供参考：上次 '+stale.sourceName+' 核验于 '+new Date(stale.verifiedAt).toLocaleString('zh-CN')+'，缓存已过期。':''
 });
}
// Stay within the local API's 120 requests/minute even for immediate, offline replies.
const sentAt=[];
async function waitForLocalSlot(signal){
 while(true){
  const now=Date.now();
  while(sentAt.length&&now-sentAt[0]>=60500)sentAt.shift();
  if(sentAt.length<115){sentAt.push(now);return;}
  $('queryProgress').textContent='等待本机查询服务的下一时段，进度已保存…';
  await new Promise((resolve,reject)=>{
   const stop=()=>{clearTimeout(timer);reject(signal.reason);};
   const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},60500+sentAt[0]-now);
   signal.addEventListener('abort',stop,{once:true});
  });
 }
}
async function lookup(group,run,previous){
 const d=group[0];
 const age=Date.now()-Date.parse(previous?.verifiedAt);
 const fresh=age>=0&&age<CACHE_AGE;
 queryController=new AbortController();
 let timer;
 try{
  if(!fresh&&getApi()===location.origin)await waitForLocalSlot(queryController.signal);
  timer=setTimeout(()=>queryController?.abort(),80000);
  if(fresh)logQuery(d.code+' · 复用 24 小时内的核验结果','cache');
  const result=fresh?previous:await streamLookup({...d,runId:run.id,skipCsres:run.restricted},queryController.signal);
  if(!fresh&&Number.isInteger(result.csRequests))run.requests=(run.requests||0)+result.csRequests;
  if(!fresh&&result.sourceRestricted&&!run.restricted){
   run.restricted=true;
   logQuery('本轮已停用工标网，后续继续核对其他来源。','warning');
  }
  if(!fresh&&result.connectionBlocked&&!result.status)result.message='查询服务联网权限不足，待补查。'+(result.message||'');
  for(const row of group){
   // An unsuccessful explicit recheck must not destroy a previous conclusion.
   if(row.status&&!result.status){
    logQuery(row.code+'：未取得新证据，已保留原结论。','warning');continue;
   }
   if(needsSupplement(row)&&row.status!=='valid'&&result.status==='valid'){
    logQuery(row.code+'：补查结果与原废止结论冲突，请手动核对。','warning');continue;
   }
   applyEvidence(row,result,fresh,previous);
  }
  if(group.length>1)logQuery('同一完整编号回填 '+group.length+' 行，已逐行核对名称。','complete');
 }catch(e){
  const message=queryStop?'已停止，待继续补查':e.name==='AbortError'?'联网超时，待核实':e.message;
  for(const row of group)if(!row.status)applyEvidence(row,{message},false,previous);
  logQuery(d.code+'：'+message,'warning');
 }finally{
  clearTimeout(timer);queryController=null;snapshotBatch();renderChecks(group);
 }
}
let activeRun=null;
async function runCheck(){
 if(queryRunning)return;
 const rows=state.session.filter(d=>!d.status||needsSupplement(d));
 if(!rows.length)return toast('本份没有待补查项目。');
 try{getApi();}catch(e){$('settingsDialog').showModal();return toast(e.message,true);}
 const groups=new Map(),prior=recentEvidence();
 for(const d of rows){
  const key=lookupKey(d);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(d);
 }
 queryStop=false;queryUI(true);snapshotBatch();
 const run=activeRun={id:uid(),restricted:false};
 let done=0;
 try{
  logQuery('本轮 '+rows.length+' 行，合并为 '+groups.size+' 项。缺少完整编号的按名称查询。');
  for(const [key,group] of groups){
   if(queryStop)break;
   $('queryProgress').textContent='正在核对 '+(done+1)+' / '+rows.length+' · '+(group[0].code||group[0].name)+(run.restricted?'（工标网已停用）':'');
   await lookup(group,run,prior.get(key));
   done+=group.length;
  }
 }finally{
  activeRun=null;queryUI(false);const saved=snapshotBatch();
  const pending=state.session.filter(d=>!d.status).length;
  const incomplete=state.session.filter(needsSupplement).length;
  $('queryProgress').textContent=(queryStop?'已停止':run.restricted?'已查完可用来源，工标网受限':'本轮结束')+' · 已核实 '+(state.session.length-pending)+' 条，待核实 '+pending+' 条'+(incomplete?'，另有 '+incomplete+' 条需补核版本信息':'')+(run.requests==null?'':' · 本轮工标网请求 '+run.requests+' 次')+(saved?'。进度已保存。':'。保存失败，请及时导出。');
 }
}
async function retryUnknown(){await runCheck();}
async function queryOne(id){
 if(queryRunning)return;
 try{getApi();}catch(e){$('settingsDialog').showModal();return toast(e.message,true);}
 const d=state.session.find(v=>v.id===id);if(!d)return;
 queryStop=false;queryUI(true);
 try{await lookup([d],{id:uid(),restricted:false});}finally{queryUI(false);}
}
function sessionField(id,key,value){const d=state.session.find(v=>v.id===id);if(!d)return;d[key]=value;if(key!=='remark')d.manual=true;if(key==='status')Object.assign(d,{sourceName:value?'人工核对':'',sourceUrl:'',verifiedAt:value?new Date().toISOString():'',attemptedAt:'',fromCache:false,sourceRestricted:false,message:'',reference:'',nameMismatch:false,nameCheck:''});if(key==='newCode'||key==='newName')d.newInfo='';persist();if(key==='status')renderChecks();}
function exportLedger(){writeExcel([plan('ledger',ledgerFiltered())],'标准、规范一览表');}
function plan(kind,rows){return {kind,rows,labName:state.settings.labName,includeSource:state.settings.exportSource,preparedBy:state.settings.preparedBy,reviewedBy:state.settings.reviewedBy,date:kind==='ledger'?state.settings.ledgerDate:state.sessionDate};}
function currentCheckPlan(){return {...plan('records',state.session),date:state.sessionDate,labName:state.sessionLabName||state.settings.labName};}
function exportCurrentCheck(){if(!state.session.length)return toast('暂无查新内容。',true);writeExcel([currentCheckPlan()],'规范查新记录_'+state.sessionDate);}
function batchPlan(id){const b=state.batches.find(v=>v.id===id);return b?{...plan('records',b.rows),date:b.date,labName:b.labName}:null;}
function exportBatch(id){const p=batchPlan(id);if(p)writeExcel([p],'规范查新记录_'+(p.date||'未填日期'));}
function writeExcel(plans,name){if(!plans[0]?.labName&&!confirm('试验室名称未填写，是否按空白名称导出？'))return;try{saveBlob(makeNormWorkbook(plans),name+'.xlsx');}catch(e){toast('无法导出：'+e.message,true);}}
function printPlan(p){let html;try{html=normPrintHTML(p);}catch(e){return toast('无法打印：'+e.message,true);}if(typeof window.NormAppBridge?.printHTML==='function'){Promise.resolve(window.NormAppBridge.printHTML({html,title:normReport(p).title})).catch(e=>toast('APP打印失败：'+e.message,true));return;}const w=window.open('','_blank');if(!w)return toast('浏览器阻止了打印窗口，请允许弹出窗口。',true);w.document.open();w.document.write(html);w.document.close();}
function printCurrent(name){printPlan(name==='ledger'?plan('ledger',ledgerFiltered()):currentCheckPlan());}
function printBatch(id){const p=batchPlan(id);if(p)printPlan(p);}
async function previewImport(file){pendingImport=null;$('confirmImport').disabled=true;if(!file)return;if(file.size>10*1024*1024)return $('importPreview').textContent='文件不能超过10MB。';try{const w=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false,cellFormula:false,cellHTML:false});pendingImport=parseWorkbook(w);pendingImport.labName=pendingImport.labName.split(/查新日期[：:]/)[0].trim();$('importPreview').textContent=`规范台账 ${pendingImport.ledger.length} 条；${pendingImport.records.length?'查新记录 1 份（'+pendingImport.records.length+' 条规范）':'无查新记录'}。试验室：${pendingImport.labName||'保留当前名称'}。${pendingImport.warnings.join(' ')}`;$('confirmImport').disabled=false;}catch(e){$('importPreview').textContent='无法导入：'+e.message;}}
function confirmImport(){const p=pendingImport;if(!p)return;const replace=$('importMode').value==='replace';if(replace&&p.ledger.length&&!confirm('替换本机规范台账？历史查新记录不受影响。'))return;if(replace&&p.ledger.length)state.ledger=[];
 // Match existing ledger rows once each. Duplicates in the incoming file keep independent names.
 const available=new Map();
 state.ledger.forEach((d,i)=>{const k=lookupKey(d);if(!available.has(k))available.set(k,[]);available.get(k).push(i);});
 for(const d of p.ledger){
  const i=available.get(lookupKey(d))?.shift();
  if(i!==undefined)state.ledger[i]={...d,id:state.ledger[i].id};else state.ledger.push(d);
 }
 if(p.labName)state.settings.labName=p.labName;if(p.records.length)state.batches.push({id:uid(),date:$('importDate').value||p.records.find(r=>r.date)?.date||'',labName:p.labName||state.settings.labName,rows:p.records.map(checkRow),createdAt:new Date().toISOString(),imported:true});persist();initInputs();render();$('importDialog').close();pendingImport=null;toast('导入完成，查新表按整份记录保存。');}
async function restoreBackup(file){if(!file)return;if(file.size>20*1024*1024)return toast('备份最多20MB。',true);try{let raw=JSON.parse(await file.text());if(Array.isArray(raw))raw={ledger:raw};if(!['ledger','standardsLedger','records','checkRecords','batches'].some(k=>Array.isArray(raw[k])))throw Error('未识别到台账或记录');const n=normalizeState(raw);if(!confirm(`恢复 ${n.ledger.length} 条规范、${n.batches.length} 份查新记录？将替换本机数据，请先备份。`))return;state=n;loadError='';persist();initInputs();render();toast('备份已恢复');}catch(e){toast('恢复失败：'+e.message,true);}}
function initInputs(){$('labName').value=state.settings.labName;$('cycleDays').value=state.settings.cycleDays;$('apiBase').value=state.settings.apiBase;$('exportSource').checked=state.settings.exportSource;$('checkDate').value=state.sessionDate;for(const id of ['preparedBy','reviewedBy','ledgerDate'])$(id).value=state.settings[id]||'';try{$('apiToken').value=sessionStorage.getItem(KEY+'-token')||'';}catch{} }

initInputs();render();if(loadError){$('storageWarning').hidden=false;$('storageWarning').textContent=loadError;}
if(state.editDraft)openEdit(state.editDraft.type,state.editDraft.id,state.editDraft.data);
if('serviceWorker' in navigator&&['https:','http:'].includes(location.protocol))navigator.serviceWorker.register('./sw.js').catch(()=>{});
