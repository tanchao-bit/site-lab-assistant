/* Loaded before tool scripts: captures detached anchor downloads and report popups. */
(()=>{'use strict';
 const root=()=>{try{return parent.SiteFiles?parent:window;}catch{return window;}},service=()=>root().SiteFiles;
 const urls=new Map(),create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
 URL.createObjectURL=b=>{const u=create(b);urls.set(u,b);return u;};URL.revokeObjectURL=u=>{urls.delete(u);revoke(u);};
 const click=HTMLAnchorElement.prototype.click;
 function download(a){if(a.dataset.systemDownload||!a.hasAttribute('download')||!service()||! /^(blob:|data:)/.test(a.href))return false;const name=a.download||'导出文件';const blob=urls.get(a.href);const pending=blob?Promise.resolve(blob):fetch(a.href).then(r=>r.blob());pending.then(b=>service().save(b,name)).catch(service().error);return true;}
 HTMLAnchorElement.prototype.click=function(){if(!download(this))return click.call(this);};
 const inputClick=HTMLInputElement.prototype.click;
 // Recreate in this tool frame so legacy XLSX receives its own realm's ArrayBuffer.
 async function pick(input){try{const picked=await service().pick(input.accept);const file=new File([picked],picked.name,{type:picked.type,lastModified:picked.lastModified});try{const data=new DataTransfer();data.items.add(file);input.files=data.files;}catch{const files=[file];files.item=i=>files[i]||null;Object.defineProperty(input,'files',{configurable:true,get:()=>files});}input.dispatchEvent(new Event('change',{bubbles:true}));}catch(e){service().error(e);}}
 HTMLInputElement.prototype.click=function(){if(this.type==='file'&&service()?.android())return void pick(this);return inputClick.call(this);};
 document.addEventListener('click',e=>{const input=e.target.closest('input[type=file]');if(input&&service()?.android()){e.preventDefault();e.stopImmediatePropagation();pick(input);return;}const a=e.target.closest('a[download]');if(a&&download(a)){e.preventDefault();e.stopImmediatePropagation();}},true);
 const open=window.open;
 window.open=function(url,...args){if((!url||url==='about:blank')&&root().SiteReports)return root().SiteReports.create(document.title,document.baseURI);return open.call(window,url,...args);};
 window.print=()=>{if(root().SiteReports)root().SiteReports.fromDocument(document);};
 window.AppFiles={android:()=>!!service()?.android(),pickImage:()=>service().pick('image/*'),save:(b,n)=>service().save(b,n),copyImage:b=>service().copyImage(b)};
})();
