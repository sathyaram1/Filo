// Preload della finestra della registrazione (src/pages/registra/): entrano lo stato e i comandi del main, escono la
// scelta dello schermo, i pezzi registrati e le scelte del riquadro finale. Nient'altro deve poter chiedere al main.

const { contextBridge, ipcRenderer } = require('electron');

const DAL_MAIN = new Set(['registra:mostra', 'registra:avvia','registra:ferma', 'registra:stato', 'registra:salvati', 'registra:errore']);
const AL_MAIN = new Set(['registra:scegli', 'registra:annulla', 'registra:manca', 'registra:partita', 'registra:fallita',
  'registra:fermata', 'registra:clic-ferma', 'registra:salva', 'registra:scarta', 'registra:apri', 'registra:cartella',
  'registra:trascina', 'registra:chiudi', 'registra:impostazioni', 'registra:misura']);

contextBridge.exposeInMainWorld('filoRegistra', {
  on: (canale, fn) => {
    if (!DAL_MAIN.has(canale)) return;
    ipcRenderer.on(canale, (_e, dati) => { try { fn(dati); } catch (_) {} });
  },
  manda: (canale, dati) => { if (AL_MAIN.has(canale)) ipcRenderer.send(canale, dati); },
  pezzo: (sorgente, byte) => ipcRenderer.send('registra:pezzo', String(sorgente), byte),
});
