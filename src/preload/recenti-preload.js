// Preload dell'elenco delle schede recenti di Ctrl+Tab (src/renderer/recenti.html): l'elenco e la scelta entrano;
// «disegnato», «vuoto» e la riga cliccata escono. Nient'altro deve poter chiedere al main.

const { contextBridge, ipcRenderer } = require('electron');

const ascolta = (canale) => (fn) => {
  ipcRenderer.on(canale, (_event, dati) => { try { fn(dati); } catch (_) {} });
};

contextBridge.exposeInMainWorld('recenti', {
  onMostra: ascolta('recenti:mostra'),
  onScelta: ascolta('recenti:scelta'),
  onNascondi: ascolta('recenti:nascondi'),
  pronto: (n) => ipcRenderer.send('recenti:pronto', n),
  vuoto: (n) => ipcRenderer.send('recenti:vuoto', n),
  scegli: (n, i) => ipcRenderer.send('recenti:scegli', n, i),
});
