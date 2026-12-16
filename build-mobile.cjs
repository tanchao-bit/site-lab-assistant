'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),vm=require('vm'),assert=require('assert/strict');
const source=path.join(__dirname,'app'),dest=path.join(__dirname,'build','mobile');
const files=[],segments=new Map();
function walk(dir,base=''){for(const f of fs.readdirSync(dir,{withFileTypes:true})){if(['unpackage','.hbuilderx'].includes(f.name))continue;const rel=base+f.name;if(/[^\x00-\x7f]/.test(f.name))segments.set(f.name,'r'+crypto.createHash('sha256').update(f.name).digest('hex').slice(0,12)+(f.isFile()?path.extname(f.name):''));if(f.isDirectory())walk(path.join(dir,f.name),rel+'/');else files.push(rel);}}
walk(source);
const rename=rel=>rel.split('/').map(v=>segments.get(v)||v).join('/');
for(const rel of files){if(rel==='preview.html')continue;const target=path.join(dest,rename(rel));fs.mkdirSync(path.dirname(target),{recursive:true});
 if(/\.(html|js|css|json|webmanifest|svg)$/.test(rel)){
  let text=fs.readFileSync(path.join(source,rel),'utf8');
  for(const [from,to]of [...segments].sort((a,b)=>b[0].length-a[0].length)){const a=path.extname(from)?from:from+'/',b=path.extname(from)?to:to+'/';text=text.replaceAll(a,b).replaceAll(encodeURIComponent(a),encodeURIComponent(b)).replaceAll(encodeURI(a),encodeURI(b));}
  fs.writeFileSync(target,text);
 }else fs.copyFileSync(path.join(source,rel),target);
}
const context={window:{}};vm.runInNewContext(fs.readFileSync(path.join(dest,'assets/catalog.js'),'utf8'),context);const catalog=context.window.APP_CATALOG;assert.equal(catalog.tools.length,48);
for(const t of catalog.tools){assert(!/[^\x00-\x7f]/.test(t.path));assert(fs.existsSync(path.join(dest,t.path)),t.name);}
let linked=0;
for(const rel of files.filter(f=>f.endsWith('.html')&&f!=='preview.html')){const file=path.join(dest,rename(rel)),text=fs.readFileSync(file,'utf8').replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi,'$1</script>');for(const m of text.matchAll(/(?:src|href)=["']([^"']+)["']/g)){const url=m[1];if(/^(?:[a-z]+:|\/\/|#|\{|\$)/i.test(url)||url.includes('${')||url.includes("'+"))continue;const target=decodeURI(url.split(/[?#]/)[0]);if(!target)continue;assert(fs.existsSync(path.resolve(path.dirname(file),target)),file+' -> '+target);linked++;}}
fs.writeFileSync(path.join(__dirname,'build','mobile-path-map.json'),JSON.stringify(Object.fromEntries(files.map(f=>[f,rename(f)])),null,2));
console.log('手机打包目录已生成：48 个入口、'+linked+' 个本地引用检查通过；中文名称保留。');
