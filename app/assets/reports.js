(()=>{'use strict';
 let frame,overlay,holder,title='试验报告',ready=Promise.resolve(),busy=false,cancelRequested=false,saving=false;
 const esc=s=>String(s).replace(/[&"<>]/g,c=>({'&':'&amp;','"':'&quot;','<':'&lt;','>':'&gt;'}[c]));
 let previousFocus, wordBuilder, zoom=0;
 function closeReport(){
  if(busy||!overlay||overlay.hidden)return;
  overlay.hidden=true;document.body.classList.remove('report-open');
  holder.replaceChildren();frame=null;wordBuilder=null;
  previousFocus?.focus?.({preventScroll:true});
 }
 function escapeReport(e){
  if(e.key!=='Escape'||!overlay||overlay.hidden||document.querySelector('dialog[open]'))return;
  e.preventDefault();e.stopImmediatePropagation();closeReport();
 }
 document.addEventListener('keydown',escapeReport,true);
 function ensure(){if(overlay)return;overlay=document.createElement('section');overlay.id='reportViewer';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-label','报告与导出');overlay.hidden=true;overlay.innerHTML='<header><strong>报告与导出</strong><select hidden aria-label="预览缩放" title="只调整预览大小，打印比例不变"><option value="0">适合宽度</option><option value=".75">75%</option><option value="1">100%</option><option value="1.25">125%</option><option value="1.5">150%</option></select><button data-action="word">下载 Word（快）</button><button data-action="pdf">下载 PDF</button><button data-action="print">打印</button><button data-action="cancel" hidden>停止生成</button><button data-action="close">关闭</button></header><div class="report-scroll"><div class="report-holder"></div></div><div class="report-message" role="status"></div>';document.body.append(overlay);holder=overlay.querySelector('.report-holder');const selector=overlay.querySelector('select');selector.hidden=!window.DesktopFiles;selector.onchange=()=>{zoom=Number(selector.value);size();};overlay.addEventListener('click',e=>{const action=e.target.dataset.action;if(action==='close')closeReport();if(action==='cancel'&&busy&&!saving){cancelRequested=true;message('正在停止生成…');}if(action==='word')exportWord();if(action==='pdf')exportPDF();if(action==='print')print();});}
 function message(s){overlay.querySelector('.report-message').textContent=s;overlay.querySelectorAll('[data-action=word],[data-action=pdf],[data-action=print],[data-action=close]').forEach(b=>b.disabled=busy);const cancel=overlay.querySelector('[data-action=cancel]');cancel.hidden=!busy;cancel.disabled=saving;}function checkCancel(){if(cancelRequested)throw new DOMException('已停止生成','AbortError');}async function saveReport(blob,name){checkCancel();saving=true;message('请选择保存位置…');return SiteFiles.save(blob,name);}
 function size(){if(!frame?.contentDocument?.body)return;const doc=frame.contentDocument,landscape=/size\s*:\s*(?:A4\s+landscape|landscape)/i.test(doc.documentElement.innerHTML);const width=landscape?1123:794;frame.style.width=width+'px';const height=Math.max(300,doc.body.scrollHeight,doc.documentElement.scrollHeight);frame.style.height=height+'px';const scale=zoom||Math.min(1,Math.max(.15,(overlay.querySelector('.report-scroll').clientWidth-24)/width));frame.style.transform='scale('+scale+')';holder.style.width=width*scale+'px';holder.style.height=height*scale+'px';}
 // Apply the same semantic cell roles to the preview, PDF and editable Word export.
 function desktopLayout(doc){
  const style=doc.createElement('style');
  style.textContent=`
   thead{display:table-header-group} tr,figure,figcaption{break-inside:avoid}
   h1,h2,h3,caption{break-after:avoid} p{orphans:2;widows:2}
   td,th{vertical-align:middle} th{font-weight:700}
   table[data-lab-grid] th,table[data-lab-grid] td{vertical-align:middle!important;white-space:normal!important;overflow-wrap:anywhere!important}
   table[data-lab-grid] th{text-align:center!important}
   .suite-report-meta:not(table){display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:0!important;border:0!important;break-inside:avoid;break-after:avoid;margin-bottom:3mm!important}
   .suite-report-meta:not(table)>div{padding:3pt 4pt!important;border:0!important;line-height:1.45!important;text-align:left!important;overflow-wrap:anywhere}
   table.meta{break-inside:avoid;break-after:avoid}table.meta td{text-align:left!important;vertical-align:middle!important;overflow-wrap:anywhere}
   table[data-lab-grid]{table-layout:fixed!important;width:100%!important;border-collapse:collapse!important}
   table[data-lab-grid] th{background:#eef3f1!important;color:#162c25!important}
   table[data-lab-grid] :is(th,td){border:1px solid #46544e!important;print-color-adjust:exact}
   table[data-lab-grid].compact-report :is(th,td){padding:2.4pt 3pt!important;font-size:9.5pt!important;line-height:1.27!important;height:auto!important}
   table[data-lab-grid] tr:has(>td[rowspan]){break-after:avoid}
   table[data-lab-grid] tr:nth-last-child(2){break-after:avoid}
   .reportGrad,.particleReport,.report-foot,.reportFoot,.reportNotes{break-inside:avoid}
   #suite-design-print .grid,.suite-report-meta{max-width:100%}
   #suite-design-print main.page{display:block!important;padding:0!important}
   #suite-design-print .page .grid{grid-template-columns:repeat(6,minmax(0,1fr))!important}
   #suite-design-print :is(.custom-spec-cell,.strength-inputs){display:block!important;min-width:0!important;white-space:normal!important;overflow-wrap:anywhere!important}
   #suite-design-print table:has(.strength-inputs) th:nth-child(2){width:30%!important}
   #suite-design-print .strength-inputs{text-align:left!important;line-height:1.45!important}
   #suite-design-print td>div{max-width:100%!important;min-width:0!important}
   #suite-design-print .wide-report tr{break-inside:avoid}
   #suite-design-print .table-wrap,#suite-design-print .table-scroll{break-before:auto}
   #suite-design-print :is(.field,.grid,.card-body,.card-head,.summary,.summary-item,.table-wrap,.table-scroll){min-width:0!important;overflow-wrap:anywhere}
   #suite-design-print .card-head,#suite-design-print .subhead{break-after:avoid;break-inside:avoid}
   #suite-design-print :is(.table-scroll,.table-wrap,.card,.card-body){overflow:visible!important}
   #suite-design-print .printed-value{white-space:normal!important;max-width:100%!important;min-width:0!important;overflow-wrap:anywhere!important;box-sizing:border-box}
   #suite-design-print :is(th,td){min-width:0!important;word-break:normal!important;overflow-wrap:anywhere!important;line-height:1.35!important}
   #suite-design-print :is(th,td) .printed-value{padding:0!important;display:inline!important}
   #suite-design-print .wide-report :is(th,td){padding:1mm .65mm!important;font-size:8.5pt!important}
   #suite-design-print table th{background:#ecf2ef!important;color:#173d31!important;text-align:center!important}
   #suite-design-print :is(.chart,svg,img){max-width:100%!important;break-inside:avoid}
   #suite-design-print .chart img{height:auto!important}
   #suite-design-print :is(.card-head,.badge,.subhead){color:#163930!important}
   #suite-design-print .summary,#suite-design-print .callout{break-inside:avoid}
   .reportPaper>.reportInfo,.reportPaper .suite-report-meta{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:0!important;border:0!important;break-after:avoid;break-inside:avoid}
   .reportPaper .reportInfo>div,.reportPaper .suite-report-meta>div{border:0!important;padding:3pt 5pt!important;line-height:1.5!important;text-align:left!important;overflow-wrap:anywhere}
  `;
  const pageRules=[...doc.styleSheets].filter(s=>!s.disabled).flatMap(s=>{try{return [...s.cssRules].filter(r=>r.type===6);}catch{return [];}});
  // A screen frame has no @page box. Mirror the printable area there without
  // adding a second margin to the native print or PDF output.
  const margin=pageRules.at(-1)?.style.margin||'12mm';
  if(!pageRules.length)style.textContent+='@page{size:A4 portrait;margin:12mm}';
  style.textContent+='@media screen{html{box-sizing:border-box;padding:'+margin+'!important}}';
  style.textContent+='body:has(table[data-lab-grid]) :is(.card,.panel,.reportPaper,.reportPage,.report-sheet,.reportSheet,.sheet,#reportSheet){border-radius:0!important;box-shadow:none!important;overflow:visible!important}';
  doc.head.append(style);
  for(const sub of doc.querySelectorAll('#page-report .cardHead'))if(sub.querySelector('h2')?.textContent.trim()==='检测报告'&&doc.querySelector('#page-report .reportPaper h1'))sub.hidden=true;
  for(const values of doc.querySelectorAll('#suite-design-print .strength-inputs')){
   values.textContent=[...values.querySelectorAll('.printed-value')].map(e=>e.textContent).join('、');
  }
  for(const label of doc.querySelectorAll('#suite-design-print .field > label')){
   if(label.parentElement.querySelector('.printed-value')&&!/[：:]$/.test(label.textContent.trim()))label.append('：');
  }
  for(const table of doc.querySelectorAll('table')){
   const head=table.tHead?.rows[0]||table.rows[0];if(!head)continue;
   if(table.closest('#suite-design-print')&&[...table.rows].some(r=>r.cells.length>=8))table.classList.add('wide-report');
   const cols=[...head.cells].map(c=>c.textContent.replace(/\s/g,''));
   if(!cols.includes('序号')||!cols.includes('检测项目')||!cols.includes('检测参数')||[...head.cells].some(c=>c.rowSpan>1||c.colSpan>1))continue;
   table.dataset.labGrid='true';
   if(table.rows.length>=25||doc.querySelector('.reportGrad'))table.classList.add('compact-report');
   if(cols.join()=='序号,检测项目,检测参数,技术要求,检测值,结果判定'){
    const group=table.querySelectorAll(':scope>colgroup>col');
    [7,18,26,18,17,14].forEach((w,i)=>{
     head.cells[i].style.setProperty('width',w+'%','important');
     group[i]?.style.setProperty('width',w+'%','important');
    });
   }
   const ends=[];
   for(const [ri,row] of [...table.rows].entries()){
    let index=0;
    for(const cell of row.cells){
     while(ends[index]>ri)index++;
     const role=cols[index],content=cell.textContent.trim();
     if(row!==head&&role){
      const align=cell.colSpan>1||/备注|说明|检测参数/.test(role)||(/技术要求|检测值/.test(role)&&content.length>14)?'left':'center';
      cell.style.setProperty('text-align',align,'important');
     }
     for(let j=0;j<cell.colSpan;j++)ends[index++]=ri+cell.rowSpan;
    }
   }
  }
 }
 function cssPrint(doc){
  // Replace print media through CSSOM, including linked styles. Screen/mobile rules
  // otherwise hide report-only sections when the phone viewport is narrow.
  const rules=list=>Array.from(list).map(r=>{if(r.type===4){if(/print/.test(r.conditionText))return rules(r.cssRules);if(/screen|width|height/.test(r.conditionText))return '';return r.cssText;}return r.cssText;}).join('\n');
  for(const sheet of [...doc.styleSheets]){try{const style=doc.createElement('style');style.textContent=rules(sheet.cssRules);sheet.disabled=true;doc.head.append(style);}catch{}}
  const extra=doc.createElement('style');extra.textContent='html,body{min-width:0!important;overflow:visible!important;height:auto!important}body{background:white!important}button,.site-lab-export-note,#suiteConnectionNotice{display:none!important}*{animation:none!important;transition:none!important}body>iframe.html2canvas-container:not(#report-canvas-frame){display:block!important}';doc.head.append(extra);
 }
 async function prepare(view){if(view!==frame)return;const doc=view.contentDocument;doc.addEventListener('keydown',escapeReport,true);await Promise.all([...doc.querySelectorAll('link[rel=stylesheet]')].map(l=>l.sheet?Promise.resolve():new Promise(r=>{l.onload=l.onerror=r;setTimeout(r,3000);})));if(frame!==view)return;cssPrint(doc);if(window.DesktopFiles)desktopLayout(doc);await doc.fonts?.ready;await Promise.all([...doc.images].map(i=>i.complete?Promise.resolve():new Promise(r=>{i.onload=i.onerror=r;setTimeout(r,4000);})));if(view===frame){size();if(!busy)message('');}}
 function create(name,base,options={}){ensure();title=name||'试验报告';
  previousFocus=document.activeElement;
  overlay.querySelector('[data-action=word]').hidden=options.word===false;
  wordBuilder=typeof options.word==='function'?options.word:null;
  overlay.querySelector('strong').textContent=window.DesktopFiles?title:'报告与导出';
  overlay.querySelector('select').value='0';zoom=0;
  overlay.hidden=false;
  overlay.querySelector('.report-scroll').scrollTo(0,0);
  overlay.querySelector('[data-action=close]').focus({preventScroll:true});document.body.classList.add('report-open');message('正在准备报告…');holder.replaceChildren();frame=document.createElement('iframe');frame.title='报告打印预览';frame.setAttribute('sandbox','allow-same-origin allow-modals');holder.append(frame);const view=frame,doc=view.contentDocument;let scheduled=false;const finish=()=>{if(scheduled||view!==frame)return;scheduled=true;ready=new Promise(r=>setTimeout(r,60)).then(()=>prepare(view));};
  // A small window facade supports the legacy document.write/print report API.
  const proxy={document:{open:()=>doc.open(),write:(...parts)=>doc.write(...parts),close:()=>{if(base&&!doc.querySelector('base')){const b=doc.createElement('base');b.href=base;doc.head.prepend(b);}doc.close();finish();}},print:finish,focus:()=>{},close:()=>{},closed:false};
  Object.defineProperty(proxy,'onload',{set:fn=>{finish();ready.then(()=>fn?.());}});return proxy;
 }
 function showHTML(html,name,base,options){const w=create(name,base,options);w.document.open();w.document.write(html);w.document.close();return w;}
 function fromDocument(source){
  source.defaultView.dispatchEvent(new Event('beforeprint'));
  const clone=source.documentElement.cloneNode(true),original=[...source.querySelectorAll('input,textarea,select,canvas')],copies=[...clone.querySelectorAll('input,textarea,select,canvas')];
  original.forEach((el,i)=>{const c=copies[i];if(el.tagName==='CANVAS'){try{const img=source.createElement('img');img.src=el.toDataURL();img.style.cssText=el.style.cssText;img.width=el.width;img.height=el.height;c.replaceWith(img);}catch{}}else if(el.tagName==='SELECT'){[...c.options].forEach((o,j)=>o.selected=el.options[j].selected);}else if(el.tagName==='TEXTAREA')c.textContent=el.value;else{c.setAttribute('value',el.value);if(el.checked)c.setAttribute('checked','');else c.removeAttribute('checked');}});
  clone.querySelectorAll('script,.jc-license-bar').forEach(n=>n.remove());clone.querySelectorAll('*').forEach(n=>{for(const a of [...n.attributes])if(a.name.startsWith('on'))n.removeAttribute(a.name);});
  const name=source.title||source.querySelector('h1')?.textContent||'试验报告';showHTML('<!doctype html>'+clone.outerHTML,name,source.baseURI);source.defaultView.dispatchEvent(new Event('afterprint'));
 }
 async function exportPDF(openForPrint=false){if(busy)return;busy=true;cancelRequested=false;saving=false;try{await ready;message('正在生成 PDF…');const doc=frame.contentDocument;const landscape=/size\s*:\s*(?:A4\s+landscape|landscape)/i.test(doc.documentElement.innerHTML),width=landscape?297:210,height=landscape?210:297;
   if(window.DesktopFiles){const data=await DesktopFiles.pdf({html:'<!doctype html>'+doc.documentElement.outerHTML,landscape});await saveReport(new Blob([data],{type:'application/pdf'}),title+'.pdf');}
   else{
    const pdf=new jspdf.jsPDF({orientation:landscape?'landscape':'portrait',unit:'mm',format:'a4'});const body=doc.body,pxWidth=frame.clientWidth,pageHeight=Math.floor(pxWidth*height/width);let y=0,page=0;const total=Math.max(body.scrollHeight,doc.documentElement.scrollHeight);const rows=[...doc.querySelectorAll('tr')].map(r=>({top:r.getBoundingClientRect().top,bottom:r.getBoundingClientRect().bottom}));
    while(y<total-2){checkCancel();let end=Math.min(y+pageHeight,total);const crossing=rows.find(r=>r.top>y+pageHeight/2&&r.top<end&&r.bottom>end);if(crossing)end=Math.floor(crossing.top);const h=Math.max(1,end-y);const canvas=await html2canvas(body,{backgroundColor:'#fff',scale:1.5,width:pxWidth,height:h,x:0,y,windowWidth:pxWidth,windowHeight:Math.max(1123,h),scrollX:0,scrollY:0,logging:false});if(page++)pdf.addPage();pdf.addImage(canvas.toDataURL('image/jpeg',.94),'JPEG',0,0,width,h*width/pxWidth);canvas.width=canvas.height=1;y=end;message('正在生成第 '+page+' 页…');}
    const blob=pdf.output('blob');checkCancel();if(openForPrint)await SiteFiles.openPDF(blob,title+'.pdf');else await saveReport(blob,title+'.pdf');
   }message(openForPrint?'已打开 PDF，可在阅读器菜单中选择打印；也可下载后发送到电脑。':'PDF 已保存');
  }catch(e){message(e.name==='AbortError'?'已停止生成或取消保存':'生成失败：'+e.message);}finally{busy=false;saving=false;message(overlay.querySelector('.report-message').textContent);}}
 async function exportWord(){if(busy||overlay.querySelector('[data-action=word]').hidden)return;busy=true;cancelRequested=false;saving=false;try{await ready;message('正在生成 Word…');const blob=await (wordBuilder?wordBuilder():ReportWord.build(frame.contentDocument,title));await saveReport(blob,title+'.docx');message('Word 已保存，可用 WPS 或 Word 打开和打印');}catch(e){message(e.name==='AbortError'?'已停止生成或取消保存':'生成失败：'+e.message);}finally{busy=false;saving=false;message(overlay.querySelector('.report-message').textContent);}}
 async function print(){if(SiteFiles.android())return exportPDF(true);try{await ready;frame.contentWindow.print();}catch(e){message(e.message);}}
 window.SiteReports={create,showHTML,fromDocument,closeReport};window.addEventListener('resize',size);
})();
