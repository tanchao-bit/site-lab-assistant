'use strict';
const http=require('node:http'),https=require('node:https');
let proxy=process.env.NORM_HTTP_PROXY||process.env.HTTP_PROXY||process.env.http_proxy||'';
if(!proxy&&process.platform==='win32')try{
 const s=require('node:child_process').execFileSync('reg.exe',['query','HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],{encoding:'utf8',windowsHide:true,timeout:3000});
 if(/ProxyEnable\s+REG_DWORD\s+0x1\b/i.test(s)){
  const v=s.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/)?.[1]?.trim()||'';
  proxy=(v.match(/(?:^|;)http=([^;]+)/)?.[1]||(!v.includes('=')?v:''));
  if(proxy&&!/^[a-z]+:\/\//i.test(proxy))proxy='http://'+proxy;
 }
}catch{}
// Proxy support is native on Node 22.21+, 24.5+ and 25+. Older runtimes retain browser fallback.
const [major,minor]=process.versions.node.split('.').map(Number);
const supported=major>=25||(major===24&&minor>=5)||(major===22&&minor>=21);
const proxyEnv=proxy&&supported?{HTTP_PROXY:proxy,HTTPS_PROXY:process.env.HTTPS_PROXY||proxy,NO_PROXY:'localhost,127.0.0.1,::1'}:undefined;
const agents=proxyEnv?{http:new http.Agent({proxyEnv}),https:new https.Agent({proxyEnv})}:null;
exports.agentFor=u=>agents?.[u.protocol==='https:'?'https':'http'];
