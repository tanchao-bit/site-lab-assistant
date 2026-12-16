const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('DesktopFiles',{
 save:arg=>ipcRenderer.invoke('file:save',arg),
 open:arg=>ipcRenderer.invoke('file:open',arg),
 reveal:path=>ipcRenderer.invoke('file:reveal',path),
 copyImage:bytes=>ipcRenderer.invoke('file:copy-image',bytes),
 pdf:arg=>ipcRenderer.invoke('report:pdf',arg)
});

contextBridge.exposeInMainWorld('DesktopLicense',{device:()=>ipcRenderer.invoke('license:device'),now:()=>ipcRenderer.invoke('license:now')});

contextBridge.exposeInMainWorld('DesktopDialogs',{show:(kind,message)=>ipcRenderer.sendSync('dialog:message',{kind,message:String(message??'')})});
