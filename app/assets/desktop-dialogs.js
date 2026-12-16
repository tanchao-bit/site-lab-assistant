(()=>{'use strict';if(!window.DesktopDialogs)return;const installed=new WeakSet();function install(target){try{if(target.location.origin!==location.origin||installed.has(target.document))return;installed.add(target.document);
 const show=(kind,message)=>{const active=target.document.activeElement;try{return window.DesktopDialogs.show(kind,String(message??''));}finally{target.focus();if(active?.isConnected)active.focus({preventScroll:true});}};
 target.alert=message=>{const text=String(message??'');if(/^(已保存|保存成功|保存完成|当前.*已保存|数据已保存)/.test(text)&&window.SiteLab){window.SiteLab.toast(text);return;}show('alert',text);};target.confirm=message=>show('confirm',message);
 target.document.addEventListener('load',event=>{if(event.target.tagName==='IFRAME')install(event.target.contentWindow);},true);for(const frame of target.document.querySelectorAll('iframe'))install(frame.contentWindow);
 }catch{}}
 let asking=false;
 function prompt(message,value=''){if(asking)return Promise.resolve(null);asking=true;return new Promise(resolve=>{
 const previous=document.activeElement,box=document.createElement('dialog');box.className='jc-input-dialog';box.setAttribute('aria-label',String(message));
 const form=document.createElement('form');form.method='dialog';const label=document.createElement('label');label.textContent=String(message);const input=document.createElement('input');input.type='text';input.value=String(value??'');input.autocomplete='off';input.maxLength=1000;label.append(input);
 const row=document.createElement('div');row.className='button-row';const cancel=document.createElement('button');cancel.type='button';cancel.className='secondary';cancel.textContent='取消';const ok=document.createElement('button');ok.type='submit';ok.className='primary';ok.textContent='确定';row.append(cancel,ok);form.append(label,row);box.append(form);document.body.append(box);let answer=null;
 form.onsubmit=e=>{e.preventDefault();answer=input.value;box.close();};cancel.onclick=()=>box.close();box.addEventListener('close',()=>{box.remove();asking=false;if(previous?.isConnected)previous.focus({preventScroll:true});resolve(answer);},{once:true});box.showModal();input.focus();input.select();});}
 window.SiteDesktopDialogs={install,prompt};install(window);})();
