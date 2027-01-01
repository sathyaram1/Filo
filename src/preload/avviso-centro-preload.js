// Preload dell'avviso al centro dello schermo (src/pages/riquadri/avviso-centro.*): entra l'avviso da disegnare, escono la
// fine, la batteria e il segnale che un dispositivo audio è cambiato.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('filoAvviso', {
  suMostra: (fn) => ipcRenderer.on('avviso-centro:mostra', (_e, dati) => { try { fn(dati); } catch (_) {} }),
  finito: (id) => ipcRenderer.send('avviso-centro:finito', id),
  batteria: (b) => ipcRenderer.send('avviso-centro:batteria', b),
  dispositivi: () => ipcRenderer.send('avviso-centro:dispositivi'),
});
