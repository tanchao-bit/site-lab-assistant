/* Android layout pass on the generated XLSX entries, before the existing ZIP writer.
   Keep the template's formulas, hidden calculation columns, number formats and print areas. */
(()=>{
 'use strict';
 const get=(el,name)=>el.getElementsByTagNameNS('*',name);
 const column=ref=>[...ref].reduce((v,c)=>26*v+c.charCodeAt(0)-64,0);
 const read=xml=>new DOMParser().parseFromString(xml,'application/xml');
 const write=doc=>new XMLSerializer().serializeToString(doc);
 function element(root,name,attrs){
  const child=root.ownerDocument.createElementNS(root.namespaceURI,(root.prefix?root.prefix+':':'')+name);
  for(const [k,v] of Object.entries(attrs))child.setAttribute(k,String(v));
  return child;
 }
 function prepare(entries,tool){
  const id=Number(tool.replace('tool-',''));
  if(!entries['xl/workbook.xml']||!entries['xl/styles.xml'])return;
  const book=read(entries['xl/workbook.xml']),root=book.documentElement;
  const sheets=get(root,'sheets')[0],styles=read(entries['xl/styles.xml']),formats=get(styles,'cellXfs')[0];
  if(!sheets||!formats)return;
  let names=get(root,'definedNames')[0];
  if(!names){names=element(root,'definedNames',{});sheets.after(names);}
  // Reuse the exact border/font of the original style with only the alignment changed.
  const left=new Map();
  function leftStyle(index){
   if(left.has(index))return left.get(index);
   const src=formats.children[index];if(!src)return index;
   const item=src.cloneNode(true),align=get(item,'alignment')[0];
   if(!align||align.getAttribute('horizontal')==='left')return index;
   const n=formats.children.length;
   align.setAttribute('horizontal','left');align.setAttribute('wrapText','1');align.setAttribute('vertical','center');
   item.setAttribute('applyAlignment','1');formats.append(item);formats.setAttribute('count',String(n+1));
   left.set(index,n);return n;
  }
  [...sheets.children].forEach((sheet,i)=>{
   const key='xl/worksheets/sheet'+(i+1)+'.xml',name=sheet.getAttribute('name');
   let xml=entries[key];if(!xml)return;
   const existing=k=>[...names.children].find(e=>e.getAttribute('name')==='_xlnm.'+k&&+e.getAttribute('localSheetId')===i);
   const ref="'"+name.replace(/'/g,"''")+"'!";
   function define(k,value){
    const node=existing(k)||element(root,'definedName',{name:'_xlnm.'+k,localSheetId:i});
    node.textContent=value;if(!node.parentNode)names.append(node);
   }
   const title=existing('Print_Titles')?.textContent.match(/!\$(\d+):\$(\d+)/);
   let header=title?[+title[1],+title[2]]:({40:[9,10],41:[11,12],42:[12,13],43:[11,12],
    44:[9,name.includes('直尺')?10:9],45:[8,8],47:[10,11]})[id];
   if((id===3||id===39)&&name==='检测记录'){
    const last=Number(xml.match(/<dimension ref="A1:V(\d+)"/)?.[1]);
    if(last){
     define('Print_Area',ref+'$A$1:$V$'+last);
     const starts=[...xml.matchAll(/<row r="(\d+)"[^>]*><c [^>]*><is><t[^>]*>试验编号<\/t>/g)].map(m=>+m[1]);
     if(starts.length<=1)header=[1,5];
     else{
      define('Print_Area',starts.map((start,j)=>ref+'$A$'+start+':$V$'+(starts[j+1]?starts[j+1]-3:last)).join(','));
      const breaks=starts.slice(1).map(r=>'<brk id="'+(r-1)+'" max="16383" man="1"/>');
      xml=xml.replace('</worksheet>','<rowBreaks count="'+breaks.length+'" manualBreakCount="'+breaks.length+'">'+breaks.join('')+'</rowBreaks></worksheet>');
     }
     xml=xml.replace('orientation="portrait"','orientation="landscape"');
    }
   }
   if(id===46){
    // Each block describes a different group of test pits, with its own physical header.
    const end=Number(existing('Print_Area')?.textContent.match(/\$N\$(\d+)$/)?.[1]);
    if(end){
     const limits=[...xml.matchAll(/<brk id="(\d+)"/g)].map(m=>+m[1]);
     define('Print_Area',[...limits,end].map((r,j)=>ref+'$A$'+(j?limits[j-1]+1:1)+':$N$'+(r===end?r:r-1)).join(','));
     xml=xml.replace('fitToHeight="0"','fitToHeight="1"');
    }
   }
   if(header&&!title)define('Print_Titles',ref+'$'+header[0]+':$'+header[1]);
   // Preserve the ledger's explicit page heights. Otherwise grow wrapped text rows
   // using the actual visible widths and merged-cell spans, never the helper columns.
   const widths=[],spans=new Map();
   for(const m of xml.matchAll(/<col min="(\d+)" max="(\d+)" width="([\d.]+)"([^>]*)\/>/g)){
    for(let j=+m[1];j<=Math.min(256,+m[2]);j++)widths[j]=m[4].includes('hidden="1"')?0:+m[3];
   }
   for(const m of xml.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/g))spans.set(m[1]+m[2],[column(m[3]),+m[4]-m[2]+1]);
   const limit=column(existing('Print_Area')?.textContent.match(/:\$([A-Z]+)/)?.[1]||'V');
   xml=xml.replace(/<row r="(\d+)"([^>]*)>([\s\S]*?)<\/row>/g,(all,num,attr,cells)=>{
    if(!cells.includes('inlineStr'))return all;
    const r=+num,isHeader=header&&r>=header[0]&&r<=header[1];
    let height=Number(attr.match(/\bht="([\d.]+)"/)?.[1]||0);
    const original=height;
    const standardRow=id===10&&cells.includes('<c r="C'+num+'"')&&!cells.includes('>标准名称</t>');
    const content=cells.replace(/<c r="([A-Z]+)(\d+)" s="(\d+)" t="inlineStr"><is><t[^>]*>([\s\S]*?)<\/t>/g,(raw,letter,row,style,value)=>{
     const c=column(letter);if(!value||c>limit||!widths[c])return raw;
     const [last,depth]=spans.get(letter+row)||[c,1];
     const capacity=widths.slice(c,last+1).reduce((a,b)=>a+b,0);
     if(id!==10&&capacity&&depth===1&&height&&r>1){
      const lines=value.replace(/&[^;]+;/g,'x').split('\n').reduce((n,t)=>n+Math.max(1,Math.ceil(t.replace(/[^\x00-\xff]/g,'xx').length/Math.max(3,capacity-1))),0);
      height=Math.max(height,Math.min(409,lines*15+6));
     }
     const note=/^(?:注[：:]|说明[：:]|试验依据[：:]|检测依据[：:]|数据来源[：:]|判定依据[：:]|备注[：:])/.test(value)||value.length>30;
     if((standardRow&&(c===3||c===8||(c===7&&name.includes('查新'))))||(!isHeader&&r>1&&note&&capacity>17&&id!==10))return raw.replace('s="'+style+'"','s="'+leftStyle(style)+'"');
     return raw;
    });
    return '<row r="'+num+'"'+(height>original?attr.replace(/ht="[\d.]+"/,'ht="'+height+'"'):attr)+'>'+content+'</row>';
   });
   if(!xml.includes('<printOptions'))xml=xml.replace('<pageMargins','<printOptions horizontalCentered="1"/><pageMargins');
   entries[key]=xml;
  });
  entries['xl/workbook.xml']=write(book);
  if(left.size)entries['xl/styles.xml']=write(styles);
 }
 window.ReportExcel={prepare};
})();
