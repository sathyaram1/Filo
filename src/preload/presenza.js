// Il gesto vero dell'utente in un frame, l'unico segnale che tiene sveglio l'orologio dell'attività (#1618.1, #1727.1).
// Lo ascoltano il preload delle pagine web (che ne fa anche il gesto per finestre e permessi), di Filo e dello strato;
// i content script contano solo lo scorrimento. Prove: tests/gesti-veri-e-finti.spec.mjs.
'use strict';

// Solo l'inizio di un gesto: il rilascio dello stesso clic non è un gesto nuovo, il tocco conta quando finisce.
const GESTI = Object.freeze(['pointerdown', 'mousedown', 'keydown', 'touchend']);
// Gli stessi tasti che nella pagina non sono un gesto (TASTI_SENZA_GESTO in services/permessiPagine.js).
const SENZA_GESTO = new Set(['Escape', 'Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'OS', 'Super', 'Hyper', 'CapsLock', 'NumLock', 'ScrollLock', 'Fn', 'FnLock', 'Symbol', 'SymbolLock']);
const OGNI_MS = 2000;

function gestoVero(e) {
  if (!e || !e.isTrusted) return false;
  if (e.type === 'keydown') return !SENZA_GESTO.has(e.key);
  return !(e.type === 'pointerdown' && e.pointerType === 'touch');
}

// La rotella dice che l'utente è lì senza essere un gesto (non apre finestre né permessi).
function presenza(ipcRenderer) {
  let ultima = -Infinity;
  return () => {
    if (performance.now() - ultima < OGNI_MS) return;
    ultima = performance.now();
    try { ipcRenderer.send('filo:presenza'); } catch (_) {}
  };
}

// Le pagine che non hanno il gesto della pagina (quelle di Filo, lo strato dei riquadri) mandano solo la presenza.
function ascolta(win, ipcRenderer) {
  const manda = presenza(ipcRenderer);
  const su = (e) => { if (gestoVero(e)) manda(); };
  for (const ev of GESTI) win.addEventListener(ev, su, { capture: true, passive: true });
  win.addEventListener('wheel', (e) => { if (e.isTrusted) manda(); }, { capture: true, passive: true });
}

module.exports = { GESTI, SENZA_GESTO, gestoVero, presenza, ascolta };
