// La porta di una pagina nella chat (#2385): mondo isolato, in sandbox, nessun modulo di Filo. Espone solo azione,
// chiedi e leggi, e dice al main quanto è alta e che è viva (un ciclo infinito ferma anche questo battito).
// Regole della porta: src/main/services/portaPagine.js e src/shared/pagineBolle.js.

const { contextBridge, ipcRenderer } = require('electron');

const chiama = (op, a, b) => ipcRenderer.invoke('pagina-bolla:porta', { op, a, b });

contextBridge.exposeInMainWorld('filo', Object.freeze({
  azione: (tipo, parametri) => chiama('azione', String(tipo == null ? '' : tipo), parametri == null ? {} : parametri),
  chiedi: (testo) => chiama('chiedi', String(testo == null ? '' : testo)),
  leggi: (cosa) => chiama('leggi', String(cosa == null ? '' : cosa)),
}));

// L'altezza del contenuto, non della vista: <html> cresce col contenuto (margini compresi), e quello che sborda dal
// body lo dice scrollHeight.
function altezza() {
  const b = document.body;
  if (!b) return 0;
  const s = getComputedStyle(b);
  const margini = (parseFloat(s.marginTop) || 0) + (parseFloat(s.marginBottom) || 0);
  return Math.ceil(Math.max(document.documentElement.getBoundingClientRect().height, b.scrollHeight + margini));
}
let detta = -1;
function dici() {
  const h = altezza();
  if (h === detta) return;
  detta = h;
  ipcRenderer.send('pagina-bolla:altezza', h);
}

setInterval(() => {
  ipcRenderer.send('pagina-bolla:battito');
  dici();
}, 1000);
window.addEventListener('DOMContentLoaded', () => {
  dici();
  try { new ResizeObserver(dici).observe(document.body); } catch (_) {}
});
window.addEventListener('load', dici);
