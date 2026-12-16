const https=require('node:https');
const urls=['https://www.baidu.com/','https://www.microsoft.com/'];
function clock(){return Promise.any(urls.map(url=>new Promise((resolve,reject)=>{const r=https.request(url,{method:'HEAD',timeout:5000,headers:{'Cache-Control':'no-cache'}},s=>{s.resume();const n=Date.parse(s.headers.date);Number.isFinite(n)&&n>1735689600000?resolve(n):reject(Error('unavailable'));});r.on('timeout',()=>r.destroy(Error('timeout')));r.on('error',reject);r.end();})));}
module.exports={clock};
