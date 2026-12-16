// Preload della striscia del lavoro fuori da Filo (src/pages/riquadri/striscia.*): entra lo stato, esce solo lo stop.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('filoStriscia', {
  suStato: (fn) => ipcRenderer.on('striscia:stato', (_e, dati) => { try { fn(dati); } catch (_) {} }),
  ferma: () => ipcRenderer.send('striscia:ferma'),
});
