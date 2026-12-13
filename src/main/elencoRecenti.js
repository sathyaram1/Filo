// L'elenco delle schede recenti che compare tenendo Ctrl dopo Ctrl+Tab (#2376): finestra figlia, una per finestra madre,
// riusata, che non prende mai il fuoco (il rilascio di Ctrl deve arrivare alla scheda). Disegna soltanto: il giro e la
// scelta li tiene tabs.js. Regole: patterns/una-finestra-a-comparsa-nasce-una-volta-e-si-riusa.md

const path = require('node:path');
const { BrowserWindow, nativeTheme } = require('electron');
const { hideForTests } = require('./test-window-mode');

const LARGHEZZA = 440;
const MARGINE = 16;
const RIGA_H = 44;
const PAD = 6;
// Oltre si scorre dentro l'elenco, che tiene in vista la scelta: nessuna scheda resta fuori.
const RIGHE_IN_VISTA = 10;
// Una pagina che non conferma il vuoto non tiene l'elenco sopra la scheda.
const TETTO_VUOTO_MS = 150;

const stati = new WeakMap();

function statoDi(parent) {
  let s = stati.get(parent);
  if (!s) { s = { win: null, pronta: false, attese: [], giro: 0, aperto: false, mani: null, posa: null }; stati.set(parent, s); }
  return s;
}

function invia(s, canale, dati) {
  if (!s.win || s.win.isDestroyed()) return;
  if (!s.pronta) { s.attese.push([canale, dati]); return; }
  try { s.win.webContents.send(canale, dati); } catch (_) {}
}

function finestra(parent) {
  if (!parent || parent.isDestroyed()) return null;
  const s = statoDi(parent);
  if (s.win && !s.win.isDestroyed()) return s;
  const win = new BrowserWindow({
    parent, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, focusable: false, show: false, hasShadow: false, width: LARGHEZZA + MARGINE * 2, height: 200,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'recenti-preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false,
    },
  });
  hideForTests(win);
  s.win = win;
  s.pronta = false;
  s.attese = [];
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.once('did-finish-load', () => {
    if (s.win !== win) return;
    s.pronta = true;
    const attese = s.attese;
    s.attese = [];
    for (const [c, d] of attese) { try { wc.send(c, d); } catch (_) {} }
  });
  wc.on('ipc-message', (_e, canale, a, b) => { if (s.win === win) dallElenco(parent, s, canale, a, b); });
  win.on('closed', () => { if (s.win === win) { s.win = null; s.pronta = false; s.aperto = false; } });
  // Col processo morto l'elenco non comparirebbe più: si butta, e il prossimo giro ne fa uno nuovo.
  wc.on('render-process-gone', () => {
    if (s.win === win) { s.win = null; s.pronta = false; s.aperto = false; }
    if (!win.isDestroyed()) win.destroy();
  });
  win.loadURL('filo://shell/recenti.html');
  return s;
}

function dallElenco(parent, s, canale, a, b) {
  if (canale === 'recenti:pronto') {
    if (!s.aperto || a !== s.giro || !s.posa || !s.win || parent.isDestroyed()) return;
    s.win.setBounds(s.posa);
    if (!s.win.isVisible()) s.win.showInactive();
  } else if (canale === 'recenti:vuoto') {
    if (!s.aperto && a === s.giro && s.win && !s.win.isDestroyed() && s.win.isVisible()) s.win.hide();
  } else if (canale === 'recenti:scegli') {
    if (!s.aperto || a !== s.giro || !s.mani) return;
    const i = Number(b);
    if (Number.isInteger(i) && i >= 0) { try { s.mani.scegli(i); } catch (_) {} }
  }
}

// La finestra nasce al primo Ctrl+Tab, mentre si aspetta: quando l'elenco serve è già carica.
function prepara(parent) {
  finestra(parent);
}

function testo(v, max) {
  const t = typeof v === 'string' ? v : String(v == null ? '' : v);
  return t.length > max ? t.slice(0, max) : t;
}

// voci: [{ titolo, indirizzo, icona }] dalla più recente; `scelta` l'indice evidenziato; mani.scegli(i) al clic.
function mostra(parent, voci, scelta, mani) {
  const s = finestra(parent);
  if (!s || !Array.isArray(voci) || !voci.length) return false;
  const n = ++s.giro;
  s.aperto = true;
  s.mani = mani || null;
  const cb = parent.getContentBounds();
  const righe = Math.min(voci.length, RIGHE_IN_VISTA);
  const W = Math.min(LARGHEZZA, Math.max(200, cb.width - 32)) + MARGINE * 2;
  // + 2: il bordo dell'elenco, che senza farebbe comparire la barra di scorrimento anche con poche righe.
  const H = righe * RIGA_H + PAD * 2 + 2 + MARGINE * 2;
  // Al centro in orizzontale, nel quarto alto della pagina: dove guarda chi ha appena premuto un tasto.
  const x = Math.round(cb.x + (cb.width - W) / 2);
  const y = Math.round(cb.y + Math.max(40, Math.min(cb.height - H, cb.height / 5)));
  s.posa = { x, y, width: Math.round(W), height: Math.round(H) };
  invia(s, 'recenti:mostra', {
    n,
    scelta,
    voci: voci.map((v) => ({
      titolo: testo(v.titolo, 500),
      indirizzo: testo(v.indirizzo, 200),
      icona: typeof v.icona === 'string' && /^data:image\//.test(v.icona) && v.icona.length < 200_000 ? v.icona : '',
    })),
    margine: MARGINE,
    scuro: nativeTheme.shouldUseDarkColors,
    vars: require('./movimento').variabili(),
  });
  return true;
}

function scegli(parent, i) {
  const s = parent && !parent.isDestroyed() ? stati.get(parent) : null;
  if (!s || !s.aperto) return;
  invia(s, 'recenti:scelta', { n: s.giro, scelta: i });
}

function nascondi(parent) {
  const s = parent && !parent.isDestroyed() ? stati.get(parent) : null;
  if (!s || !s.aperto) return;
  s.aperto = false;
  s.mani = null;
  const n = s.giro;
  // Si svuota prima di sparire: alla comparsa dopo non si rivede per un istante l'elenco di prima.
  invia(s, 'recenti:nascondi', { n });
  const win = s.win;
  setTimeout(() => { if (!s.aperto && s.giro === n && win && !win.isDestroyed() && win.isVisible()) win.hide(); }, TETTO_VUOTO_MS);
}

const aperto = (parent) => { const s = parent && stati.get(parent); return !!(s && s.aperto); };

module.exports = { prepara, mostra, scegli, nascondi, aperto, RIGHE_IN_VISTA };
