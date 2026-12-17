/* Native DOCX paragraphs/tables; only individual report charts are images. */
(()=>{'use strict';
 window.ReportWord={build:async function(doc,title){
  const D=window.docx;if(!D)throw Error('Word 导出组件未加载');
  const root=doc.getElementById('suite-design-print')||doc.body,landscape=/size\s*:\s*(?:A4\s+landscape|landscape)/i.test(doc.documentElement.innerHTML);
  const pageWidth=landscape?16838:11906,width=pageWidth-1800,font={ascii:'Times New Roman',hAnsi:'Times New Roman',eastAsia:'宋体'};
  const style=e=>doc.defaultView.getComputedStyle(e),hidden=e=>['SCRIPT','STYLE','BUTTON','NAV','LINK','TEMPLATE'].includes(e.tagName)||style(e).display==='none'||style(e).visibility==='hidden';
  const text=e=>{if(e.nodeType===3)return e.textContent;if(e.nodeType!==1||hidden(e))return '';if(e.tagName==='INPUT')return ['checkbox','radio'].includes(e.type)?(e.checked?'☑':'☐'):e.value;if(e.tagName==='SELECT')return e.selectedOptions[0]?.textContent||'';if(e.tagName==='TEXTAREA')return e.value;if(e.tagName==='BR')return '\n';return [...e.childNodes].map(text).join('');};
  const clean=e=>text(e).replace(/[ \t]+/g,' ').replace(/\n\s*\n/g,'\n').trim();
  function runs(e,opt={}){if(e.nodeType===3)return [new D.TextRun({text:e.textContent.replace(/\s+/g,' '),font,size:22,...opt})];if(e.nodeType!==1||hidden(e))return [];if(e.tagName==='BR')return [new D.TextRun({break:1})];if(['INPUT','SELECT','TEXTAREA'].includes(e.tagName))return [new D.TextRun({text:text(e),font,size:22,...opt})];const next={...opt};if(['B','STRONG','TH'].includes(e.tagName)||Number(style(e).fontWeight)>=600)next.bold=true;if(e.tagName==='SUB')next.subScript=true;if(e.tagName==='SUP')next.superScript=true;return [...e.childNodes].flatMap(c=>runs(c,next));}
  const alignOf=e=>{
   const align=style(e).textAlign;
   return align.endsWith('right')||align==='end'?D.AlignmentType.RIGHT:
    align.endsWith('center')?D.AlignmentType.CENTER:align==='justify'?D.AlignmentType.JUSTIFIED:D.AlignmentType.LEFT;
  };
  function para(e,cell=null,nodes=[e]){
   const heading=/^H[1-6]$/.test(e.tagName),title=e.tagName==='H1';
   const size=cell?.size||(title?32:heading?25:22);
   const alignment=cell?.align||(title?D.AlignmentType.CENTER:alignOf(e));
   return new D.Paragraph({
    children:nodes.flatMap(n=>runs(n,{size,bold:heading||cell?.header||Number(style(e).fontWeight)>=600})),
    alignment,spacing:{before:heading?100:0,after:cell?0:title?210:85,line:cell?250:310},
    ...(heading?{keepNext:true}:{})
   });
  }
  // A compact, borderless label/value grid keeps sample metadata together.
  function infoGrid(items){
   const edge={style:D.BorderStyle.NONE,size:0,color:'FFFFFF'},rows=[],half=Math.floor(width/2);
   for(let i=0;i<items.length;i+=2){
    const cells=items.slice(i,i+2).map(e=>new D.TableCell({
     width:{type:D.WidthType.DXA,size:half},verticalAlign:D.VerticalAlign.CENTER,
     margins:{top:50,bottom:65,left:60,right:75},children:[para(e,{size:21,align:D.AlignmentType.LEFT})]
    }));
    if(cells.length===1)cells.push(new D.TableCell({width:{type:D.WidthType.DXA,size:width-half},children:[new D.Paragraph('')]}));
    rows.push(new D.TableRow({cantSplit:true,children:cells}));
   }
   return new D.Table({width:{type:D.WidthType.DXA,size:width},columnWidths:[half,width-half],layout:D.TableLayoutType.FIXED,
    borders:{top:edge,left:edge,right:edge,bottom:edge,insideHorizontal:edge,insideVertical:edge},rows});
  }
  async function picture(el){
   let url=el.src;if(el.tagName.toLowerCase()==='svg'){const copy=el.cloneNode(true);copy.setAttribute('xmlns','http://www.w3.org/2000/svg');const orig=[el,...el.querySelectorAll('*')],cloned=[copy,...copy.querySelectorAll('*')];orig.forEach((n,i)=>{const c=style(n);for(const k of ['fill','stroke','stroke-width','font-size','font-family','font-weight'])cloned[i].style.setProperty(k,c.getPropertyValue(k));});url='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(copy));}
   const im=new Image();await new Promise((res,rej)=>{im.onload=res;im.onerror=()=>rej(Error('报告图表读取失败'));im.src=url;});
   const scale=Math.min(1,(width/15)/Math.max(1,im.naturalWidth),600/Math.max(1,im.naturalHeight));const w=Math.max(1,Math.round(im.naturalWidth*scale)),h=Math.max(1,Math.round(im.naturalHeight*scale));
   const canvas=document.createElement('canvas');canvas.width=w*1.5;canvas.height=h*1.5;canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height);const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));if(!blob)throw Error('图表生成失败');
   return new D.Paragraph({alignment:D.AlignmentType.CENTER,children:[new D.ImageRun({type:'png',data:new Uint8Array(await blob.arrayBuffer()),transformation:{width:w,height:h}})],spacing:{after:100}});
  }
  async function table(el){const occupied=[],placements=[];let columns=0;const rows=[...el.rows].filter(r=>!hidden(r));for(let ri=0;ri<rows.length;ri++){let col=0;const row=[];for(const cell of [...rows[ri].cells].filter(c=>!hidden(c))){while(occupied[ri]?.[col])col++;row.push({cell,col});for(let y=ri;y<ri+cell.rowSpan;y++){occupied[y]??=[];for(let x=col;x<col+cell.colSpan;x++)occupied[y][x]=true;}col+=cell.colSpan;}columns=Math.max(columns,occupied[ri]?.length||col);placements.push(row);}if(!columns)return null;
   // Use the rendered grid, including widths set by each report's print stylesheet.
   const sample=placements.find(row=>row.length===columns&&row.every(({cell})=>cell.colSpan===1));
   const weights=Array.from({length:columns},(_,i)=>sample?.[i].cell.offsetWidth||1);
   const total=weights.reduce((a,b)=>a+b,0),widths=weights.map(w=>Math.round(width*w/total));
   widths[columns-1]+=width-widths.reduce((a,b)=>a+b,0);
   const output=[],size=columns>9?17:columns>6||el.classList.contains('compact-report')?18:20;
   for(let ri=0;ri<placements.length;ri++){
    const cells=[],inHead=rows[ri].parentElement.tagName==='THEAD'||(ri===0&&placements[ri].every(p=>p.cell.tagName==='TH'));
    for(const {cell,col} of placements[ri]){
     const header=inHead||cell.tagName==='TH';
     const styleAlign=alignOf(cell),value=clean(cell);
     let align=header?D.AlignmentType.CENTER:styleAlign;
     if(!header&&!cell.style.textAlign&&styleAlign===D.AlignmentType.LEFT&&/^(?:[≤≥<>±+-]?[\d.]+%?|合格|不合格|符合|不符合|—)$/.test(value))align=D.AlignmentType.CENTER;
     const children=await visitChildren(cell,{align,size,header});
     cells.push(new D.TableCell({columnSpan:cell.colSpan,rowSpan:cell.rowSpan,
      width:{size:widths.slice(col,col+cell.colSpan).reduce((a,b)=>a+b,0),type:D.WidthType.DXA},
      verticalAlign:D.VerticalAlign.CENTER,margins:{top:65,bottom:65,left:75,right:75},
      shading:header?{fill:'E9F1EE'}:undefined,children:children.length?children:[new D.Paragraph('')]}));
    }
    output.push(new D.TableRow({...(inHead?{tableHeader:true}:{}),cantSplit:true,height:{value:inHead?475:400,rule:D.HeightRule.ATLEAST},children:cells}));
   }
   const border=el.matches('table.meta')?{style:D.BorderStyle.NONE,size:0,color:'FFFFFF'}:{style:D.BorderStyle.SINGLE,size:4,color:'66756E'};return new D.Table({width:{size:width,type:D.WidthType.DXA},columnWidths:widths,layout:D.TableLayoutType.FIXED,borders:{top:border,bottom:border,left:border,right:border,insideHorizontal:border,insideVertical:border},rows:output});
  }
  async function visitChildren(el,cell=null){
   const output=[];let inline=[];
   // Never clone a cell into a detached <p>. Computed alignment, selected values
   // and inherited typography are available only on the attached report nodes.
   const flush=()=>{
    if(inline.some(n=>clean(n)))output.push(para(el,cell,inline));
    inline=[];
   };
   for(const node of el.childNodes){
    if(node.nodeType===3){if(node.textContent.trim()||inline.length)inline.push(node);continue;}
    if(node.nodeType!==1||hidden(node))continue;
    const tag=node.tagName.toUpperCase();
    if(['IMG','SVG','TABLE'].includes(tag)){
     flush();const item=tag==='TABLE'?await table(node):await picture(node);
     if(item)output.push(item);continue;
    }
    if(!cell&&node.matches('#suite-design-print .grid')){
     const fields=[...node.children].filter(e=>!hidden(e)&&clean(e));
     if(fields.length>=2&&fields.every(e=>e.matches('.field')&&!e.querySelector('table,svg,img'))){
      flush();output.push(infoGrid(fields),new D.Paragraph({spacing:{line:85,after:0}}));continue;
     }
    }
    if(!cell&&node.matches('.reportInfo,.report-info,.report-meta,.reportMeta,.suite-report-meta')){
     const fields=[...node.children].filter(e=>!hidden(e)&&clean(e));
     if(fields.length>=2&&fields.length%2===0&&!node.querySelector('table,svg,img')&&fields.every(e=>e.matches('div,span,p,label'))){
      flush();output.push(infoGrid(fields),new D.Paragraph({spacing:{line:85,after:0}}));continue;
     }
    }
    if(['SPAN','B','STRONG','I','EM','SUB','SUP','BR','INPUT','SELECT','TEXTAREA','LABEL','SMALL','A'].includes(tag)&&!node.querySelector('table,img,svg')){
     inline.push(node);continue;
    }
    flush();
    if(!node.querySelector('table,img,svg,div,section,p,h1,h2,h3,h4,ul,ol')&&clean(node))output.push(para(node,cell));
    else output.push(...await visitChildren(node,cell));
   }
   flush();return output;
  }
  const children=await visitChildren(root);if(!children.length)throw Error('报告没有可导出的内容');
  return D.Packer.toBlob(new D.Document({creator:'工地试验助手',title,styles:{default:{document:{run:{font,size:22,color:'000000'}}}},sections:[{properties:{page:{size:{width:11906,height:16838,orientation:landscape?D.PageOrientation.LANDSCAPE:D.PageOrientation.PORTRAIT},margin:{top:900,bottom:900,left:900,right:900}}},children}]}));
 }};
})();
