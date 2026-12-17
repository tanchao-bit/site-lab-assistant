// One page plan for Android preview, PDF and "open to print". Rasterize only visible
// pages and retain compressed previews, not a bitmap as tall as the entire report.
(()=>{'use strict';
 const rect=el=>el.getBoundingClientRect();
 function plan(doc,width,height){
  const body=doc.body,css=doc.defaultView.getComputedStyle(doc.documentElement);
  const top=Math.max(23,Math.round(parseFloat(css.paddingTop)||0));
  const bottom=Math.max(24,Math.round(parseFloat(css.paddingBottom)||0));
  const heightAvailable=height-top-bottom,area=rect(body);
  const sheets=[...body.querySelectorAll(':scope > .sheet')];
  if(sheets.length&&sheets.every(el=>el.querySelector('.signature'))){
   return sheets.map(el=>({y:Math.floor(rect(el).top),h:Math.ceil(rect(el).height),pad:0}));
  }
  const pages=[],keep=[],headers=[],breaks=[];
  let first=Math.floor(area.top),last=first;
  const solo=[...body.querySelectorAll('.approval,.book-cover')];
  const book=body.querySelector('.report-container .rpt-table');
  function protect(start,end){
   if(end>start&&end-start<heightAvailable*.92)keep.push({start:Math.floor(start),end:Math.ceil(end)});
  }
  const items=body.querySelectorAll('h1,h2,h3,h4,p,li,th,td,tr,thead,table,figure,img,svg,.reportInfo,.suite-report-meta,.report-foot,.reportFoot,.reportNotes,.reportGrad,.particleReport,.card-head,.subhead,.grid,.summary,.caption,.signature,.chart,.callout,div,section,article,footer');
  for(const el of items){
   const box=rect(el);
   if(!box.height||!box.width||el.closest('.approval,.book-cover'))continue;
   const style=doc.defaultView.getComputedStyle(el);
   if(style.visibility==='hidden'||style.position==='fixed')continue;
   const start=box.top,end=box.bottom;
   if(!el.matches('div,section,article')||!el.children.length||el.matches('.ratio-panel,.foot,.result-box')||style.breakInside.startsWith('avoid'))last=Math.max(last,end);
   const table=el.tagName==='TABLE';
   if(el.matches('thead')&&el.closest('table')){
    const tbl=rect(el.closest('table'));
    headers.push({y:Math.floor(start),h:Math.ceil(box.height+1),end:tbl.bottom});
   }
   if(table&&el.rows.length>1){
    const head=el.tHead;
    const first=el.rows[head?.rows.length||1];
    if(first)protect(start,rect(first).bottom);
   }
   if(el.matches('tr,td[rowspan],thead,p,li,h1,h2,h3,h4,img,figure,svg,.chart,.caption,.summary,.grid, .report-foot,.reportFoot,.reportNotes,.signature,.reportInfo,.suite-report-meta,.ratio-panel,.ratio-item,.result-box,.result-strip,.metric-strip,.candidate-grid,.oac-grid,.summary-item,.foot,.field')||
      style.breakInside.startsWith('avoid')||table&&box.height<heightAvailable*.35)protect(start,end);
   if(el.matches('h1,h2,h3,h4,.caption,.subhead,.card-head')||style.breakAfter.startsWith('avoid')){
    const next=el.nextElementSibling;
    if(next&&rect(next).height)protect(start,Math.min(rect(next).bottom,rect(next).top+54));
   }
   if(/^(always|page)$/.test(style.breakBefore))breaks.push(Math.floor(start));
   if(/^(always|page)$/.test(style.breakAfter))breaks.push(Math.ceil(end));
  }
  if(last===first)last=Math.ceil(area.bottom);
  last=Math.ceil(last)+1;
  if(solo.length)last=Math.min(last,Math.floor(rect(solo[0]).top));
  breaks.sort((a,b)=>a-b);
  let y=first;
  while(y<last-1){
   const header=headers.find(t=>t.y+t.h<=y+2&&t.end>y+2&&t.h<heightAvailable*.3);
   const capacity=heightAvailable-(header?.h||0);
   const limit=last-y<=capacity*1.10?last:y+capacity;
   let end=breaks.find(b=>b>y+10&&b<limit)||limit;
   // Moving a cut before a merged row may also move it inside the preceding title.
   while(end<last){
    const crossing=keep.filter(r=>r.start>y+4&&r.start<end&&r.end>end);
    if(!crossing.length)break;
    end=Math.min(...crossing.map(r=>r.start));
   }
   if(last-end<3)end=last;
   pages.push({y,h:end-y,pad:top,header,number:book?pages.length+1:0});
   y=end;
  }
  for(const sheet of solo){
   const r=rect(sheet);
   pages.push({y:Math.floor(r.top),h:Math.ceil(r.height)+1,pad:top});
  }
  return pages;
 }
 function create(frame,holder,scroll,landscape){
  const doc=frame.contentDocument,width=landscape?1123:794,height=landscape?794:1123;
  const pages=plan(doc,width,height);
  if(!pages.length)throw Error('未找到可打印的报告内容');
  const pane=document.createElement('div');
  pane.className='page-stack';
  frame.classList.add('report-source');
  frame.tabIndex=-1;
  holder.append(pane);
  let dead=false,queue=Promise.resolve(),observer,printing=false;
  const visible=new Set(),pending=new Set(),urls=new Map();
  const thumbs=pages.map((_,i)=>{
   const item=document.createElement('div');
   item.className='paper-preview';item.dataset.index=i;
   item.setAttribute('aria-label','第 '+(i+1)+' 页');
   item.innerHTML='<span>第 '+(i+1)+' / '+pages.length+' 页 · 正在准备</span>';
   pane.append(item);return item;
  });
  function size(zoom){
   const scale=zoom||Math.min(1,Math.max(.15,(scroll.clientWidth-20)/width));
   holder.style.width=Math.round(width*scale)+'px';holder.style.height='auto';
   for(const t of thumbs)t.style.height=Math.round(height*scale)+'px';
  }
  async function draw(i){
   if(dead)return;
   const pg=pages[i],canvas=document.createElement('canvas');
   const ratio=1.5;
   canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
   const ctx=canvas.getContext('2d');
   ctx.scale(ratio,ratio);ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
   const scale=Math.min(1,(height-pg.pad-(pg.pad?Math.max(22,pg.pad):0))/(pg.h+(pg.header?.h||0)));
   let dest=pg.pad;
   async function part(y,h){
    if(dead)return;
    const slice=await html2canvas(doc.documentElement,{backgroundColor:'#fff',scale:ratio,
      width,height:h,x:0,y,windowWidth:width,windowHeight:frame.clientHeight,
      scrollX:0,scrollY:0,logging:false,removeContainer:true});
    ctx.drawImage(slice,width*(1-scale)/2,dest,width*scale,h*scale);
    dest+=h*scale;slice.width=slice.height=1;
   }
   if(pg.header)await part(pg.header.y,pg.header.h);
   await part(pg.y,pg.h);
   if(pg.number){
    ctx.fillStyle='#42564e';ctx.font='12px sans-serif';ctx.textAlign='center';
    ctx.fillText('第 '+pg.number+' 页',width/2,height-21);
   }
   const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.95));
   canvas.width=canvas.height=1;
   if(!jpeg)throw Error('页面生成失败，请释放内存后重试');
   if(!dead)return jpeg;
  }
  function render(i){
   const task=queue.then(()=>draw(i));queue=task.catch(()=>{});return task;
  }
  function preview(i){
   if(dead||printing||pending.has(i)||urls.has(i)||!visible.has(i))return;
   pending.add(i);
   const task=queue.then(async()=>{
    if(!visible.has(i)||printing||dead)return;
    const blob=await draw(i);
    if(!blob||!visible.has(i)||dead)return;
    const img=new Image();img.alt='第 '+(i+1)+' 页，共 '+pages.length+' 页';
    const url=URL.createObjectURL(blob);urls.set(i,url);img.src=url;
    thumbs[i].replaceChildren(img);
   });
   queue=task.catch(e=>{thumbs[i].textContent='本页预览失败，点击重试 · '+e.message;thumbs[i].onclick=()=>preview(i);})
    .finally(()=>pending.delete(i));
  }
  function release(i){
   visible.delete(i);
   if(!urls.has(i))return;
   URL.revokeObjectURL(urls.get(i));urls.delete(i);thumbs[i].textContent='第 '+(i+1)+' 页';
  }
  size(0);
  observer=new IntersectionObserver(entries=>{
   for(const e of entries){
    const i=Number(e.target.dataset.index);
    if(e.isIntersecting){visible.add(i);preview(i);}else release(i);
   }
  },{root:scroll,rootMargin:'200px 0px'});
  thumbs.forEach(t=>observer.observe(t));
  return {count:pages.length,size,async write(pdf,check,notify){
   printing=true;
   try{
    for(let i=0;i<pages.length;i++){
     check();notify('正在生成 PDF · 第 '+(i+1)+' / '+pages.length+' 页');
     const blob=await render(i);check();
     if(i)pdf.addPage();
     pdf.addImage(new Uint8Array(await blob.arrayBuffer()),'JPEG',0,0,landscape?297:210,landscape?210:297);
    }
   }finally{printing=false;visible.forEach(preview);}
  },dispose(){dead=true;observer.disconnect();urls.forEach(url=>URL.revokeObjectURL(url));urls.clear();}};
 }
 window.ReportPages={create};
})();
