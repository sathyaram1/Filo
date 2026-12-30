// Preload del contagocce (src/pages/riquadri/contagocce.*): entra la foto dello schermo, escono solo il colore scelto,
// la rinuncia e il «pronta». La foto resta in questa finestra.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('filoContagocce', {
  suFoto: (fn) => ipcRenderer.on('contagocce:foto', (_e, dati) => { try { fn(dati); } catch (_) {} }),
  pronta: () => ipcRenderer.send('contagocce:pronta'),
  scelto: (hex) => ipcRenderer.send('contagocce:scelto', { hex: String(hex || '') }),
  rinuncia: () => ipcRenderer.send('contagocce:rinuncia'),
});
