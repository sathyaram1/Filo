// Preload della scheda «Porta qui le password» (src/renderer/porta-password.html): lo stato entra, escono i gesti
// dell'utente, la misura e il percorso di un file trascinato. Nient'altro deve poter chiedere al main.

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('portaPassword', {
  onStato: (fn) => {
    ipcRenderer.on('porta-password:stato', (_event, stato) => { try { fn(stato); } catch (_) {} });
  },
  gesto: (g) => ipcRenderer.send('porta-password:gesto', g),
  file: (fase, file) => {
    let percorso = '';
    try { percorso = webUtils.getPathForFile(file); } catch (_) {}
    if (percorso) ipcRenderer.send('porta-password:gesto', { fai: 'file', fase, file: percorso });
  },
  misura: (h) => ipcRenderer.send('porta-password:misura', h),
});
