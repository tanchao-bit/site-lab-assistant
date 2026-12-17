(()=>{'use strict';
 const root=window.parent,lab=root.SiteLab,store=root.WorkspaceStore;if(!lab)return;
 const desktop=!!root.DesktopFiles;
 if(desktop)document.documentElement.classList.add('suite-pc');
 const toolId=lab.currentTool(),mobile=matchMedia('(max-width:760px), (orientation:landscape) and (max-height:500px)');
 document.querySelectorAll('button').forEach(b=>{if(/^(打印报告|打印检测报告|报告 \/ 导出)$/.test(b.textContent.trim()))b.textContent='报告与导出';});
 function polishControls(){

  for(const example of document.querySelectorAll('button')){
   if(!/^(载入|加载)?(完整)?示例$/.test(example.textContent.trim())||example.closest('dialog'))continue;
   const row=example.parentElement,buttons=[...row.children].filter(e=>e.tagName==='BUTTON');
   if(buttons.length<3||row.querySelector('input,select'))continue;
   row.classList.add('ux-main-actions');row.parentElement.classList.add('ux-action-parent');
   for(const b of buttons){const t=b.textContent.trim();const short=/示例$/.test(t)?'示例':t==='历史记录'?'历史':t==='清空本页'?'清空':null;if(short&&t!==short)b.textContent=short;if(/报告|打印/.test(b.textContent))b.classList.add('ux-report-action');}
  }
  for(const button of document.querySelectorAll('button')){
   if(!/^(生成.*编号|下一个编号)$/.test(button.textContent.trim())||button.closest('.ux-number-row'))continue;
   let field=button.closest('.field'),input=field?.querySelector('input:not([type=checkbox]):not([type=hidden])');
   if(!input){input=document.querySelector('input#sampleNo,input[data-path="info.sampleNo"],input[data-info="sampleNo"],input[data-project="sampleNo"]');field=input?.closest('.field');}
   if(!field||!input)continue;
   button.textContent='生成下一个编号';
   const oldButtonParent=button.parentElement,oldInputParent=input.parentElement;
   const row=document.createElement('div');row.className='ux-number-row';field.classList.add('ux-number-field','ux-wide');field.classList.remove('sampleNoControl');field.append(row);row.append(input,button);
   for(const old of new Set([oldButtonParent,oldInputParent]))if(old!==field&&!old.children.length&&!old.textContent.trim())old.remove();
  }
 }
 function widen(){polishControls();document.querySelectorAll('button').forEach(b=>{if(/^(打印报告|打印检测报告|报告 \/ 导出)$/.test(b.textContent.trim()))b.textContent='报告与导出';});document.querySelectorAll('.form-grid input,.form-grid select,.grid .field input,.grid .field select,.grid2 .field input,.grid2 .field select').forEach(el=>{const field=el.closest('.field,label')||el.parentElement;if(field.parentElement?.matches('.form-grid,.grid,.grid2')&&(/编号|规范|规格|名称|判定依据/.test(field.querySelector('label')?.textContent||field.textContent)||/sample|code|standard|spec|name/i.test(el.id))){field.classList.add('ux-wide');}});}
 widen();
 let pendingControls=0;
 const controlSelector='button,input,select';
 new MutationObserver(changes=>{
  if(pendingControls)return;
  // Drawing, charts, progress counters and status text do not change form layout.
  const affected=changes.some(change=>change.target.matches?.('button')||[...change.addedNodes].some(n=>
   n.nodeType===1&&(n.matches(controlSelector)||n.querySelector(controlSelector))));
  if(!affected)return;
  pendingControls=requestAnimationFrame(()=>{pendingControls=0;widen();});
 }).observe(document.body,{childList:true,subtree:true});
 document.addEventListener('change',e=>{if(e.target.tagName==='SELECT'){e.target.title=e.target.selectedOptions[0]?.textContent||'';if(desktop)return;let caption=e.target.nextElementSibling?.matches('.ux-select-value')?e.target.nextElementSibling:null;if(e.target.clientWidth&&e.target.scrollWidth<=e.target.clientWidth&&e.target.selectedOptions[0]?.textContent?.length*14<e.target.clientWidth-30){caption?.remove();return;}if(!caption){caption=document.createElement('small');caption.className='ux-select-value';e.target.after(caption);}caption.textContent=e.target.selectedOptions[0]?.textContent||'';}});
 // Record only save actions that actually changed persistent tool data.
 document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!/^保存|完成.*保存/.test(b.textContent.trim()))return;const before=new Map(Object.entries(localStorage));setTimeout(async()=>{if(before.size===localStorage.length&&[...before].every(([k,v])=>localStorage.getItem(k)===v))return;const name=[...document.querySelectorAll('input')].find(i=>/sample(Code|No)|sampleId|mixName|projectName/i.test(i.id))?.value;try{await store.put('records',{id:toolId+'-'+Date.now(),tool:toolId,name:name||document.title,date:Date.now()});}catch{lab.toast('工具数据已保存，但工作记录索引写入失败');}},500);});
 const metadata=[...document.querySelectorAll('input[id]')].map(el=>{const label=(document.querySelector('label[for="'+el.id+'"]')?.textContent||el.closest('.field')?.querySelector('label')?.textContent||'').trim();const key=/^(工程名称|项目名称)$/.test(label)?'project':/^(检测单位|试验单位)$/.test(label)?'lab':/^(试验人员|试验人|检测人)$/.test(label)?'person':null;return{el,key};}).filter(x=>x.key);
 if(metadata.length){const b=document.createElement('button');b.textContent='填入工程资料';b.className='ux-profile';b.onclick=()=>{let n=0;const p=lab.profile();for(const{el,key}of metadata)if(!el.value.trim()&&p[key]){el.value=p[key];el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));n++;}lab.toast(n?'已补充 '+n+' 项空白资料':'没有可补充的空白项，请先在“我的”保存常用资料');};metadata[0].el.closest('.card,.panel,section')?.prepend(b);}
 if(['tool-13','tool-14'].includes(toolId)){
  const sections=[...document.querySelectorAll('section[id^="step"]')];let active=0;
  const bar=document.createElement('nav');bar.className='ux-stepbar';bar.innerHTML='<button data-move="-1">上一步</button><button data-save>保存草稿</button><button data-move="1">下一步</button><small role="status"></small>';document.body.append(bar);
  function show(index,scroll=true){active=Math.max(0,Math.min(sections.length-1,index));sections.forEach((el,i)=>el.classList.toggle('ux-step-hidden',i!==active));bar.querySelector('[data-move="-1"]').disabled=active===0;bar.querySelector('[data-move="1"]').disabled=active===sections.length-1;const fields=[...sections[active].querySelectorAll('input:not([type=checkbox]):not([type=radio]),select')];bar.querySelector('small').textContent='第 '+(active+1)+' / '+sections.length+' 步 · '+fields.filter(e=>e.value.trim()).length+'/'+fields.length+' 项已填（含默认值）';document.querySelectorAll('.side a[href^="#step"]').forEach(a=>a.classList.toggle('active',a.getAttribute('href')==='#'+sections[active].id));if(scroll&&mobile.matches)sections[active].scrollIntoView({block:'start'});}
  bar.onclick=e=>{const button=e.target.closest('button');if(!button)return;if(button.hasAttribute('data-save')){try{if(window.designDraft){if(window.designDraft.persist()===false)throw Error('草稿暂存失败，请使用报告导出留存');lab.toast('设计草稿已暂存');}else throw Error('草稿服务未就绪，请使用页面保存按钮');}catch(err){lab.toast(err.message);}return;}if(+button.dataset.move===1){const invalid=[...sections[active].querySelectorAll('input')].find(el=>el.willValidate&&!el.validity.valid);if(invalid){invalid.reportValidity();return;}}show(active+Number(button.dataset.move));};
  document.addEventListener('click',e=>{const link=e.target.closest('a[href^="#step"]');if(!link||!mobile.matches)return;const i=sections.findIndex(s=>'#'+s.id===link.getAttribute('href'));if(i>=0){e.preventDefault();show(i);}},true);let refreshStep=0;
 const countFields=()=>{if(!sections.length||!mobile.matches||refreshStep)return;refreshStep=requestAnimationFrame(()=>{refreshStep=0;show(active,false);});};
 document.addEventListener('input',countFields);document.addEventListener('change',countFields);
 mobile.addEventListener('change',()=>{if(sections.length)show(active,false);});if(sections.length&&(!desktop||mobile.matches))show(0,false);
 }
 if(['tool-11','tool-12'].includes(toolId)){
  const pin=document.querySelector('.photo-pin,.preview-pin');if(pin){
   if(toolId==='tool-12'){const tabs=document.querySelector('.tabs'),home=tabs.parentElement,marker=document.createComment('tabs');home.insertBefore(marker,tabs);const arrange=()=>{if(matchMedia('(max-width:850px)').matches&&!matchMedia('(orientation:landscape) and (max-height:500px)').matches)pin.append(tabs);else marker.after(tabs);};arrange();window.addEventListener('resize',arrange);}
  }
 }
})();
