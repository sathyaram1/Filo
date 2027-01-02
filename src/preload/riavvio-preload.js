// Preload dell'avviso dell'ultimo minuto (src/pages/riquadri/riavvio.*): entra lo stato, esce solo «qualcuno ha toccato».

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('filoRiavvio', {
  suStato: (fn) => ipcRenderer.on('riavvio:stato', (_e, dati) => { try { fn(dati); } catch (_) {} }),
  gesto: () => ipcRenderer.send('riavvio:gesto'),
});
