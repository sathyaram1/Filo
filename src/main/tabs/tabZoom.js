// I gesti dello zoom visti dal main, dove la pagina non arriva: i tasti prima di lei, e il ponte fra i riquadri e il frame principale.
// Non zooma da sé: consegna tutto al preload del frame principale (src/preload/wheel-zoom.js), porta unica dello zoom.
// Regole: patterns/lo-zoom-lo-tiene-filo-non-la-pagina.md.

const { clipboard } = require('electron');
require('../../shared/zoomPagina');
const { staRegistrandoTasti } = require('../shortcuts');
const Strade = require('../services/contatoriStrade');

// Ctrl +/-/0 per la pagina `wc`, da dove arriva il tasto: la pagina stessa o un riquadro di Filo sopra di lei
// (#1509.1). true = preso.
function zoomDaTasto(wc, input) {
  const Z = globalThis.SN_ZOOM;
  const verso = Z && input && input.type === 'keyDown' ? Z.tastoZoom(input) : null;
  if (!verso) return false;
  try { wc.send('filo:zoom-key', verso); } catch (_) {}
  if (!input.isAutoRepeat) Strade.misura('azione', globalThis.SN_CONTATORI_STRADE?.ZOOM[verso] || '', 'scorciatoia', { incognito: Strade.incognitoDi(wc) });
  return true;
}

// Ctrl+rotella che Chromium segnala per la pagina `wc` (o per un riquadro di Filo sopra di lei). Non sulle pagine di
// Filo, dove l'editor sceglie da sé.
function rotellaZoom(wc, dir) {
  let url = '';
  try { url = wc.getURL(); } catch (_) {}
  if (/^filo:/i.test(url)) return;
  try { wc.send('filo:zoom-rotella', dir === 'in' ? 'in' : 'out'); } catch (_) {}
}

function installZoom(wc) {
  const Z = globalThis.SN_ZOOM;
  if (!wc || !Z || typeof wc.on !== 'function') return;

  // Qui il tasto arriva prima del documento e di qualunque riquadro: un sito
  // non lo zittisce riscrivendosi, e un clic dentro un iframe non lo perde.
  // Col campo della percentuale aperto, anche le cifre: il fuoco non conta.
  let campo = false;
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || staRegistrandoTasti(wc)) return;
    if (zoomDaTasto(wc, input)) {
      event.preventDefault();
      return;
    }
    const perCampo = campo ? Z.tastoPerCampo(input) : null;
    if (!perCampo) return;
    event.preventDefault();
    if (perCampo === 'incolla') {
      Promise.resolve().then(() => clipboard.readText()).then((t) => String(t || ''), () => '')
        .then((testo) => { try { wc.send('filo:zoom-campo-tasto', { incolla: testo }); } catch (_) {} });
      return;
    }
    const key = String(input.key || '');
    if (key === 'Enter' || key === 'Tab' || key === 'Escape') statoCampo(false);
    try { wc.send('filo:zoom-campo-tasto', { key }); } catch (_) {}
  });
  const riquadri = () => {
    try { return wc.mainFrame.framesInSubtree.filter((f) => f !== wc.mainFrame); }
    catch (_) { return []; }
  };
  // Anche i riquadri lo sanno: un tasto che arriva comunque a loro va al campo.
  function statoCampo(aperto) {
    campo = aperto === true;
    for (const f of riquadri()) { try { f.send('filo:zoom-campo-stato', campo); } catch (_) {} }
  }
  const chiudiCampo = () => { campo = false; };
  wc.on('did-start-navigation', (_e, _url, inPagina, principale) => { if (principale && !inPagina) chiudiCampo(); });
  wc.on('render-process-gone', chiudiCampo);

  // Ctrl+rotella che nessuno ha preso (un riquadro senza il nostro preload, un
  // ascoltatore spento da un documento riscritto). Chromium lo segnala qui anche
  // quando il preload l'ha già preso: decide lui se è un'eco (#686.1: ogni scatto
  // valeva due passi).
  wc.on('zoom-changed', (_e, dir) => rotellaZoom(wc, dir));

  // La rotella premuta vista prima della pagina: un sito che annulla le pressioni, o che in un riquadro riempito da
  // lui ascolta prima di Filo, non la spegne (#686.5, #686.8). Link e campi li decide il preload, che vede la pagina.
  // Il destro, ovunque nella scheda, toglie la percentuale di passaggio: sopra un riquadro di un altro sito lo
  // copriva, e il menu del tasto destro lì dentro non si lasciava cliccare.
  wc.on('before-mouse-event', (_e, m) => {
    if (!m || m.type !== 'mouseDown') return;
    if (m.button === 'right') { try { wc.send('filo:zoom-destro'); } catch (_) {} return; }
    if (m.button !== 'middle') return;
    try { wc.send('filo:zoom-medio', { x: Number(m.x) || 0, y: Number(m.y) || 0 }); } catch (_) {}
  });

  if (!wc.ipc || typeof wc.ipc.on !== 'function') return;
  wc.ipc.on('filo:zoom-chiedi-durata', (e) => {
    if (e.senderFrame !== wc.mainFrame) return;
    Promise.resolve(globalThis.SN_STORAGE?.getSettings?.()).then((s) => s, () => null).then((s) => {
      const ms = globalThis.SN_CONST?.opzioniZoomPagina?.(s && s.zoomPagina)?.riquadroMs;
      if (Number.isFinite(ms)) { try { e.senderFrame.send('filo:zoom-durata', ms); } catch (_) {} }
    });
  });
  let modalita = false;
  const principale = (e) => { try { return e.senderFrame === wc.mainFrame; } catch (_) { return false; } };

  // La modalità rotella la tiene il frame principale; i riquadri devono saperla
  // per fermare la rotella e i clic invece di lasciarli alla pagina.
  wc.ipc.on('filo:zoom-modalita', (e, on) => {
    if (!principale(e)) return;
    modalita = on === true;
    for (const f of riquadri()) { try { f.send('filo:zoom-modalita', modalita); } catch (_) {} }
  });
  // Il campo si apre solo con un clic vero nel frame principale, e lì si chiude.
  wc.ipc.on('filo:zoom-campo', (e, aperto) => {
    if (principale(e)) statoCampo(aperto === true);
  });
  wc.ipc.on('filo:zoom-ciao', (e) => {
    if (principale(e) || !e.senderFrame) return;
    try { e.senderFrame.send('filo:zoom-modalita', modalita); } catch (_) {}
    try { e.senderFrame.send('filo:zoom-campo-stato', campo); } catch (_) {}
  });
  wc.ipc.on('filo:zoom-gesto', (e, g) => {
    if (principale(e)) return;
    const gesto = Z.gestoValido(g);
    if (!gesto) return;
    try { wc.send('filo:zoom-gesto', gesto); } catch (_) {}
  });
  wc.on('did-navigate', () => { modalita = false; campo = false; });
}

module.exports = { installZoom, zoomDaTasto, rotellaZoom };
