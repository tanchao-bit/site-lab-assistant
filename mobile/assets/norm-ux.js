(()=>{'use strict';
 // Only affect the visible list. Full ledger, saved history and exports retain their order.
 const filter=$('resultFilter'),search=$('resultSearch'),status=$('filterStatus');
 let shown=0,lastSession;
 function match(d,q){
  if(filter.value==='pending'&&d.status&&!needsSupplement(d))return false;
  if(filter.value==='change'&&!d.upcoming&&!['updated','obsolete'].includes(d.status))return false;
  if(filter.value==='name'&&!d.nameMismatch)return false;
  return !q||[d.code,d.name,d.matchedName,d.matchedCode,d.newName,d.newCode].some(v=>batchName(v).includes(q));
 }
 function apply(indices){
  if(state.sessionId!==lastSession){
   search.value='';filter.value='';lastSession=state.sessionId;
  }
  const q=batchName(search.value),rows=$('checkList').rows;
  if(!indices)shown=0;
  for(const i of indices||state.session.keys()){
   const row=rows[i];if(!row)continue;
   if(indices&&row.dataset.shown==='1')shown--;
   row.hidden=!match(state.session[i],q);
   row.dataset.shown=row.hidden?'0':'1';
   if(!row.hidden)shown++;
  }
  status.textContent=state.session.length&&(q||filter.value)?'已显示 '+shown+' / '+state.session.length+' 条，导出仍包含整份记录。':'';
  $('resultTools').hidden=!state.session.length;
  $('retryBtn').disabled=queryRunning||!state.session.some(d=>!d.status||needsSupplement(d));
  $('manualBtn').disabled=queryRunning;
  $('check').classList.toggle('running',queryRunning);
 }
 search.oninput=filter.onchange=()=>apply();
 window.filterNormRows=apply;
 window.closeMobilePanel=()=>{
  if($('checkEditDialog').open){closeReview();return true;}
  if($('editDialog').open){closeEdit();return true;}
  return false;
 };
 apply();
})();
