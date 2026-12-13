// Preload della tastiera su schermo (src/pages/tastiera/): entra lo stato da disegnare, escono i tasti premuti (per
// posto, mai come eventi già fatti), il trascinamento, la misura, il menu e la chiusura. Nient'altro arriva al main.

const { contextBridge, ipcRenderer } = require('electron');

const DAL_MAIN = new Set(['tastiera:stato']);
const AL_MAIN = new Set(['tastiera:pronta', 'tastiera:premi', 'tastiera:chiudi', 'tastiera:menu', 'tastiera:fumetto',
  'tastiera:sposta', 'tastiera:misura']);

contextBridge.exposeInMainWorld('filoTastiera', {
  on: (canale, fn) => {
    if (!DAL_MAIN.has(canale)) return;
    ipcRenderer.on(canale, (_e, dati) => { try { fn(dati); } catch (_) {} });
  },
  manda: (canale, dati) => { if (AL_MAIN.has(canale)) ipcRenderer.send(canale, dati); },
});
