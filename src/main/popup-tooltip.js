// Tooltip su BrowserWindow trasparente: la shell è alta 88px e le
// WebContentsView delle tab coprono qualunque tooltip DOM che sborda.
// La window si crea una volta e si riusa (hide, non close: il reload a ogni hover si vede).

const { BrowserWindow, nativeTheme } = require('electron');
const path = require('node:path');
const { hideForTests } = require('./test-window-mode');
const { quandoSparita } = require('./popup-anteprima');

let tipWin = null;
let tipReady = false;
let pendingShow = null;
let giro = 0;
// Dove l'ha chiesto chi lo mostra, e la larghezza della finestra: il posto vero si sa solo col testo misurato.
let posto = null;

// Il fumetto sta tutto dentro la finestra di Filo: vicino al bordo destro si sposta a sinistra quanto basta (#2097). Se
// è più largo della finestra vince il lato sinistro, dove comincia la frase.
function xDentro(x, largo, madre) {
  return Math.max(madre.x, Math.min(x, madre.x + madre.width - largo));
}
// Fra la richiesta e la misura il fumetto non è ancora visibile, ma è di chi l'ha chiesto.
let chiesto = false;

function ensureWin(parentWin) {
  if (tipWin && !tipWin.isDestroyed()) return tipWin;
  tipWin = new BrowserWindow({
    parent: parentWin,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    focusable: false,
    show: false,
    hasShadow: false,
    width: 200,
    height: 30,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'tooltip-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Da nascosta risponde come da visibile: il primo fumetto non aspetta un processo in secondo piano (#871.4).
      backgroundThrottling: false,
    },
  });
  // Il fumetto compare sotto il puntatore: se prendesse lui il mouse, la barra non saprebbe che il
  // puntatore l'ha lasciata (resterebbero aperti il fumetto e le larghezze ferme dopo una chiusura, #428).
  tipWin.setIgnoreMouseEvents(true);
  tipReady = false;
  // Da filo://shell per stare nel processo della barra. Le prove lo riconoscono dall'indirizzo intero, non dall'inizio
  // (#1722): tests/unit/proveRiconosconoFinestre.test.mjs.
  const questa = tipWin;
  require('./processoDellaBarra').conLaBarra(parentWin, tipWin.webContents, 'filo://shell/fumetto.html', {
    libero: () => tipWin === questa && !chiesto && !questa.isVisible(),
    rifai: () => { questa.destroy(); tipWin = null; if (!parentWin.isDestroyed()) ensureWin(parentWin); },
  });
  tipWin.webContents.once('did-finish-load', () => {
    tipReady = true;
    if (pendingShow) {
      const { madre, text, x, y } = pendingShow;
      pendingShow = null;
      if (madre && !madre.isDestroyed()) doShow(madre, text, x, y);
    }
  });
  // Col processo morto il fumetto non comparirebbe più: si butta, e il prossimo ne fa uno nuovo.
  questa.webContents.on('render-process-gone', () => {
    if (tipWin === questa) { tipWin = null; tipReady = false; }
    if (!questa.isDestroyed()) questa.destroy();
  });
  tipWin.webContents.on('ipc-message', (_e, channel, payload) => {
    if (channel === 'size' && tipWin && !tipWin.isDestroyed()) {
      // Nascosto mentre misurava (il puntatore se n'è andato in quell'istante): hideTooltip non l'ha trovato
      // visibile, e mostrarlo adesso lo lascerebbe appeso senza nessuno che lo tolga più.
      if (!payload || payload.giro !== giro) return;
      const w = Math.max(20, payload.w + 4);
      const h = Math.max(16, payload.h + 4);
      const b = tipWin.getBounds();
      tipWin.setBounds({ x: posto ? xDentro(posto.x, w, posto.madre) : b.x, y: b.y, width: w, height: h });
      // Nei test resta invisibile: è una finestra a sé (vedi test-window-mode.js).
      hideForTests(tipWin);
      if (!tipWin.isVisible()) tipWin.showInactive();
    }
  });
  return tipWin;
}

function doShow(parentWin, text, x, y) {
  if (!tipWin || tipWin.isDestroyed()) return;
  const cb = parentWin.getContentBounds();
  // Dimensione provvisoria: la corregge l'handler 'size' quando il renderer misura il testo.
  const px = cb.x + Math.round(x);
  const py = cb.y + Math.round(y);
  // Larga quanto il fumetto più largo (320px): più stretta, il testo andrebbe a capo prima di essere misurato.
  posto = { x: px, madre: { x: cb.x, width: cb.width } };
  tipWin.setBounds({ x: px, y: py, width: 340, height: 30 });
  let colori = {};
  try { colori = require('./movimento').fumetto(nativeTheme.shouldUseDarkColors); } catch (_) {}
  tipWin.webContents.send('set', { text, colori, giro });
}

function showTooltip(parentWin, text, x, y) {
  const mio = ++giro;
  chiesto = true;
  quandoSparita(parentWin, () => {
    // Nascosto o sostituito mentre aspettava la carta: non compare più.
    if (mio !== giro || !parentWin || parentWin.isDestroyed()) return;
    ensureWin(parentWin);
    if (!tipReady) {
      pendingShow = { madre: parentWin, text, x, y };
      return;
    }
    doShow(parentWin, text, x, y);
  });
}

function hideTooltip() {
  giro++;
  chiesto = false;
  if (tipWin && !tipWin.isDestroyed() && tipWin.isVisible()) tipWin.hide();
  pendingShow = null;
}

// La finestra madre è pronta: il fumetto nasce adesso, così il primo passaggio dopo l'avvio non aspetta un processo
// nuovo e compare come i successivi (#871.4, la regola del menu: #1090).
function preparaSuggerimento(parentWin) {
  // Un suggerimento chiesto prima lo fa nascere subito.
  return Promise.resolve().then(() => require('./processoDellaBarra').quandoCalma(parentWin)).then(() => {
    if (parentWin && !parentWin.isDestroyed()) ensureWin(parentWin);
  }).catch(() => {});
}

module.exports = { showTooltip, hideTooltip, preparaSuggerimento, xDentro };
