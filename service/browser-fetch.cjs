'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{execFile}=require('node:child_process'),{promisify}=require('node:util');
const execute=promisify(execFile);
async function browserPage(url,signal){
 const u=new URL(url);if(!['www.csres.com','csres.com'].includes(u.hostname)||!['http:','https:'].includes(u.protocol)||u.username||u.password||u.port)throw Error('浏览器查询地址不允许');
 if(process.platform!=='win32')throw Error('当前设备无法使用Windows浏览器兜底，请检查查询服务网络');
 const candidates=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean).flatMap(base=>[path.join(base,'Microsoft/Edge/Application/msedge.exe'),path.join(base,'Google/Chrome/Application/chrome.exe')]);
 let browser;for(const file of candidates)try{await fs.access(file);browser=file;break;}catch{}
 if(!browser)throw Error('直连失败且未找到Edge/Chrome，请检查网络或安装浏览器');
 const tempRoot=path.resolve(os.tmpdir()),profile=await fs.mkdtemp(path.join(tempRoot,'norm-csres-'));
 try{const {stdout}=await execute(browser,['--headless=new','--disable-gpu','--disable-extensions','--no-first-run','--user-data-dir='+profile,'--dump-dom','--virtual-time-budget=6000',url],{signal,timeout:18000,maxBuffer:2*1024*1024,encoding:'utf8',windowsHide:true});if(!stdout.includes('<html')||/chrome-error:\/\/|id="main-frame-error"|ERR_(?:CONNECTION|HTTP|PROXY|NAME|TIMED)/.test(stdout))throw Object.assign(Error('普通浏览器也无法连接工标网，请检查当前网络后补查'),{code:'ENETUNREACH'});return stdout;}
 finally{const target=path.resolve(profile);if(path.dirname(target).toLowerCase()===tempRoot.toLowerCase()&&path.basename(target).startsWith('norm-csres-'))try{await fs.rm(target,{recursive:true,force:true,maxRetries:2,retryDelay:100});}catch{}}
}
module.exports={browserPage};
