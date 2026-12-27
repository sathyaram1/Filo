// Una scheda che riposava si ricarica quando la apri: finché la pagina non disegna si vede la sua anteprima, non il bianco.
// La disegna la shell sotto la vista, resa trasparente: sopra coprirebbe i clic. Spente le anteprime, niente foto.
// Lato shell: src/renderer/foto-scheda.js; prova: tests/schede-a-riposo.spec.mjs

const Sfondo = require('../sfondoDelTema');
const { riquadroArrivato } = require('../services/riquadroArrivato');

// Una pagina che non arriva non resta coperta da una che sembra pronta: poi torna il bianco di sempre.
const TETTO_MS = 8_000;
const DISEGNATA_JS = `new Promise((r) => {
  new PerformanceObserver((l, o) => { o.disconnect(); r(1); }).observe({ type: 'paint', buffered: true });
})`;

/** `tab` è appena venuta davanti e si sta ricaricando. Ritorna la funzione che toglie la foto, o null se non c'è. */
function mostra(win, tab, foto) {
  if (!foto || !foto.src || !win || win.isDestroyed()) return null;
  const { view } = tab;
  const wc = view.webContents;
  let via = false;
  const daPagina = () => { if (riquadroArrivato(wc.mainFrame)) wc.mainFrame.executeJavaScript(DISEGNATA_JS).then(togli, togli); };
  // Un `did-fail-load` di un riquadro della pagina non dice niente della pagina.
  const fallita = (_e, _c, _d, _u, principale) => { if (principale) togli(); };
  const togli = () => {
    if (via) return;
    via = true;
    clearTimeout(tetto);
    wc.removeListener('did-navigate', daPagina);
    wc.removeListener('did-fail-load', fallita);
    Sfondo.scopri(view, false);
    try { if (!win.isDestroyed()) win.webContents.send('shell:foto-scheda', null); } catch (_) {}
  };
  const tetto = setTimeout(togli, TETTO_MS);
  tetto.unref?.();
  wc.once('did-navigate', daPagina);
  wc.on('did-fail-load', fallita);
  Sfondo.scopri(view, true);
  win.webContents.send('shell:foto-scheda', { src: foto.src, area: view.getBounds() });
  return togli;
}

module.exports = { mostra };
