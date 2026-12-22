// Preload della vista delle conferme sopra un sito (src/renderer/conferma.html): riceve la domanda,
// rimanda la risposta e i tasti per il campo di chi scriveva nella pagina, e chiede la spiegazione del comando a schermo.
// Nient'altro deve poter chiedere al main.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('conferma', {
  onMostra: (fn) => {
    ipcRenderer.on('conferma:mostra', (_event, richiesta) => { try { fn(richiesta); } catch (_) {} });
  },
  onTema: (fn) => {
    ipcRenderer.on('conferma:tema', (_event, tema) => { try { fn(tema); } catch (_) {} });
  },
  onVia: (fn) => {
    ipcRenderer.on('conferma:via', () => { try { fn(); } catch (_) {} });
  },
  esito: (id, ok) => ipcRenderer.send('conferma:esito', { id, ok: ok === true }),
  tasto: (id, tasto) => ipcRenderer.send('conferma:tasto', { id, tasto: String(tasto || '') }),
  spiega: (id) => new Promise((resolve) => {
    const arrivato = (_event, r) => {
      if (!r || r.id !== id) return;
      ipcRenderer.removeListener('conferma:spiegato', arrivato);
      resolve({ ok: r.ok === true, fa: String(r.fa || ''), tocca: String(r.tocca || '') });
    };
    ipcRenderer.on('conferma:spiegato', arrivato);
    ipcRenderer.send('conferma:spiega', { id });
  }),
});
