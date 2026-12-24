// Il menu a comparsa di Filo (tasto destro su una scheda, Impostazioni/App/Profilo, avvisi, barra laterale): una
// finestra figlia per finestra madre, perché l'HTML della shell non sta sopra le schede. Non decide le voci.
// Regole: patterns/una-finestra-a-comparsa-nasce-una-volta-e-si-riusa.md

const { BrowserWindow, nativeTheme } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { hideForTests } = require('./test-window-mode');
const { collegaScorciatoie } = require('./shortcuts');

const INDIRIZZO = 'filo://shell/menu.html';
const DIARIO = globalThis.__diarioMenu = [];
const nota = (che, pila) => { DIARIO.push(`${Date.now() % 1e6} ${che}${pila ? ' @ ' + new Error().stack.split('\n').slice(2, 8).map((x) => x.trim().replace(/^at /, '').replace(/\(.*[\\/]/, '(')).join(' < ') : ''}`); if (DIARIO.length > 160) DIARIO.shift(); };
require('electron').app.on('web-contents-created', (_e, wc) => {
  const u = () => { try { return `${wc.id}:${wc.getURL().slice(0, 50)}`; } catch (_) { return '?'; } };
  for (const ev of ['focus', 'did-start-loading', 'did-finish-load', 'did-navigate', 'destroyed']) wc.on(ev, () => nota(`${ev} ${u()}`));
  const f = wc.focus.bind(wc); wc.focus = () => { nota(`wc.focus() ${u()}`, true); f(); };
});
const stati = new WeakMap();
// Un menu solo in tutta l'app: aprirne uno in un'altra finestra chiude questo.
let inVista = null;

// Icone dei menu a elenco: il popup è una finestra a sé e non carica src/shared/icons.js, quindi
// queste ne sono una COPIA — una voce che sta in tutte e due deve disegnare lo stesso. Il menu a icone (griglia)
// prende le sue da src/shared/icons.js nel main, e le manda già disegnate.
const ICON_PATHS = {
  // `note` in src/shared/icons.js: gli appunti vivono nell'editor, stessa icona.
  editor:
    '<path d="M6 3.5h8l4 4v13H6z"/>' +
    '<path d="M14 3.5v4h4"/>' +
    '<path d="M9 12.5h6"/>' +
    '<path d="M9 15.8h4"/>',

  feedback:
    '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',

  options:
    '<circle cx="12" cy="12" r="3"/>' +
    '<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1.08z"/>',

  sliders:
    '<path d="M4 7h9"/>' +
    '<path d="M17 7h3"/>' +
    '<circle cx="15" cy="7" r="2"/>' +
    '<path d="M4 17h3"/>' +
    '<path d="M11 17h9"/>' +
    '<circle cx="9" cy="17" r="2"/>',

  lock:
    '<rect x="5" y="11" width="14" height="9" rx="1.5"/>' +
    '<path d="M8 11V8a4 4 0 0 1 8 0v3"/>',

  // Le righe dei permessi del sito nel menu della scheda (#2087): le icone dei segni sulla linguetta (SN_PERMESSI_SCHEDA).
  mic:
    '<rect x="9" y="3.5" width="6" height="10" rx="3"/>' +
    '<path d="M6 11.5a6 6 0 0 0 12 0"/><path d="M12 17.5v3"/><path d="M9 20.5h6"/>',
  camera:
    '<rect x="3" y="8" width="18" height="12" rx="2"/>' +
    '<path d="M8 8l1.5-2.5h5L16 8"/><circle cx="12" cy="14" r="3.2"/>',
  location:
    '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.5"/>',
  windowFrame:
    '<rect x="3" y="4.5" width="18" height="15" rx="2"/>' +
    '<path d="M3 9h18"/><path d="M6 6.75h.01"/><path d="M8.5 6.75h.01"/>',
  bell:
    '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  clipboard:
    '<rect x="5" y="5" width="14" height="16" rx="2"/>' +
    '<path d="M9 3.5h6v3H9z"/><path d="M9 12h6"/><path d="M9 15.5h4"/>',
  readAloud:
    '<path d="M3.5 18L8 6l4.5 12"/><path d="M5.2 14h5.6"/>' +
    '<path d="M16 9.5a4 4 0 0 1 0 5"/><path d="M18.8 7a7.5 7.5 0 0 1 0 10"/>',
  wifi:
    '<path d="M2.5 9a14 14 0 0 1 19 0"/><path d="M5.5 12.5a9.5 9.5 0 0 1 13 0"/>' +
    '<path d="M8.75 15.75a4.75 4.75 0 0 1 6.5 0"/><path d="M12 19.25h.01"/>',
  pencil:
    '<path d="M4 20l4.5-1L19 8.5a2 2 0 0 0-3-3L5.5 15.5z"/><path d="M14 7.5l3 3"/>',
  openTab:
    '<path d="M13 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-7"/><path d="M14 4h6v6"/><path d="M20 4l-9 9"/>',

  transparency:
    '<path d="M12 6.6C10.4 5.1 8.3 4.6 4 4.6v12.6c4.3 0 6.4.5 8 2 1.6-1.5 3.7-2 8-2V4.6c-4.3 0-6.4.5-8 2z"/>' +
    '<path d="M12 6.6v14.6"/>',

  novita:
    '<rect x="3.5" y="8" width="17" height="4" rx="1"/>' +
    '<path d="M5 12v8h14v-8"/>' +
    '<path d="M12 8v12"/>' +
    '<path d="M12 8c-1.4-2.8-5-3.4-5-1.3C7 8 9.6 8 12 8z"/>' +
    '<path d="M12 8c1.4-2.8 5-3.4 5-1.3C17 8 14.4 8 12 8z"/>',

  close:
    '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',

  // Freccia indietro: COPIA di `back` in src/shared/icons.js. Voce «Torna indietro» del menu dell'avviso del sito.
  back:
    '<path d="M19 12H5"/>' +
    '<path d="M11 6l-6 6 6 6"/>',

  duplicate:
    '<rect x="9" y="9" width="11" height="11" rx="2"/>' +
    '<path d="M5 15V5a2 2 0 0 1 2-2h10"/>',

  help:
    '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>' +
    '<path d="M9.2 9.3a2.8 2.8 0 0 1 5.4 1c0 1.8-2.6 2.4-2.6 2.4"/>' +
    '<path d="M12 15.2h.01"/>',

  user:
    '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',

  // Due monete: COPIA di `credits` in src/shared/icons.js. Voce «Crediti» del menu Profilo.
  credits:
    '<circle cx="9" cy="9" r="6"/>' +
    '<path d="M17.6 10.3A6 6 0 1 1 10.3 17.6"/>' +
    '<path d="M8 6.8h1.2v4.4"/>',

  incognito:
    '<path d="M3 10.5h18"/>' +
    '<path d="M6 10.5l1.4-4.3A2.2 2.2 0 0 1 9.5 4.7h5a2.2 2.2 0 0 1 2.1 1.5L18 10.5"/>' +
    '<circle cx="7.8" cy="17" r="2.6"/>' +
    '<circle cx="16.2" cy="17" r="2.6"/>' +
    '<path d="M10.4 16.6q1.6-1 3.2 0"/>',

  models:
    '<circle cx="12" cy="5" r="2"/>' +
    '<circle cx="5.5" cy="18" r="2"/>' +
    '<circle cx="18.5" cy="18" r="2"/>' +
    '<path d="M11 6.7L6.5 16.3"/>' +
    '<path d="M13 6.7L17.5 16.3"/>' +
    '<path d="M7.5 18L16.5 18"/>',

  decks:
    '<rect x="8" y="5" width="10" height="14" rx="1.5"/>' +
    '<path d="M6.5 7.2l-2.9.8 3.1 11 3.4-.9"/>',

  scacchissimi:
    '<circle cx="12" cy="8" r="2.6"/>' +
    '<path d="M10.7 5.8L9 3.2M13.3 5.8L15 3.2"/>' +
    '<path d="M9.8 10.6c0 2.8-1.3 5-2.8 7.2h10c-1.5-2.2-2.8-4.4-2.8-7.2"/>' +
    '<path d="M6 20.5h12"/>',

  board:
    '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/>' +
    '<path d="M9 5v14"/>' +
    '<path d="M15 5v14"/>',

  download:
    '<path d="M12 3v11"/>' +
    '<path d="M8 10.5l4 4 4-4"/>' +
    '<path d="M4 19h16"/>',

  saveForLater:
    '<path d="M7 4h10a1 1 0 0 1 1 1v15.2l-6-3.8-6 3.8V5a1 1 0 0 1 1-1z"/>',
  memory:
    '<path d="M9.5 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 1.5 5A3 3 0 0 0 9.5 20c1.3 0 2.5-.8 2.5-2V6a2.5 2.5 0 0 0-2.5-2z"/>' +
    '<path d="M14.5 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-1.5 5A3 3 0 0 1 14.5 20c-1.3 0-2.5-.8-2.5-2V6a2.5 2.5 0 0 1 2.5-2z"/>',
};

function iconSvg(name, size) {
  const inner = ICON_PATHS[name];
  if (!inner) return '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" ` +
    `viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ` +
    `stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}

// A larghezza fissa le voci lunghe (l'email dell'account) venivano ellissate:
// si stima il testo più lungo, fra un minimo e un massimo.
const MENU_MIN_W = 200;
const MENU_MAX_W = 340;
function computeMenuWidth(entries) {
  const H_PADDING = 28;   // padding orizzontale dell'item (14px * 2)
  const ICON_COL = 28;    // icona (18px) + gap (10px) quando presente
  let needed = MENU_MIN_W;
  for (const e of entries || []) {
    if (!e || e.type === 'separator') continue;
    const label = String(e.label || '');
    // Stima generosa (~0.6 * font-size per carattere): meglio larghi che troncati.
    const fontPx = e.disabled ? 12 : 13;
    const charW = fontPx * 0.6;
    const hasIcon = !!e.icon && ICON_PATHS[e.icon];
    const SUB_COL = e.subAction ? 30 : 0;
    const HINT_COL = e.hint ? 10 + Math.ceil(String(e.hint).length * 12 * 0.6) : 0;
    const w = H_PADDING + (hasIcon ? ICON_COL : 0) + SUB_COL + HINT_COL + Math.ceil(label.length * charW);
    if (w > needed) needed = w;
  }
  return Math.min(MENU_MAX_W, needed);
}

// ── Geometria ─────────────────────────────────────────────────────────────
const ITEM_H = 36;
const SEP_H = 9;
const PAD = 8;
// Gutter trasparente che contiene INTERA l'ombra CSS (0 4px 20px): più stretto, l'ombra finiva di colpo (feedback alpha).
const MARGIN = 26;

// Dove sta la finestra del menu, in coordinate schermo: il menu ancorato a `x`, il bordo alto ~6px sotto `y`.
function posizione(parentWin, entries, x, y) {
  const griglia = aGriglia(entries) ? misuraGriglia(entries) : null;
  const WIDTH = griglia ? griglia.larghezza : computeMenuWidth(entries);
  let contentH = PAD * 2;
  if (griglia) contentH += griglia.altezza;
  else for (const e of entries) contentH += e && e.type === 'separator' ? SEP_H : ITEM_H;
  const WIN_W = WIDTH + MARGIN * 2;
  const WIN_H = contentH + MARGIN * 2;
  const cb = parentWin.getContentBounds();
  // Con la riga del nome al passaggio il menu a riposo è più basso di lei, e la finestra le tiene il posto sopra.
  const sopra = griglia && alPassaggio() ? NOME_H : 0;
  let popX = cb.x + x - MARGIN;
  let popY = Math.max(cb.y - MARGIN, cb.y + y + 6 - MARGIN - sopra);
  if (popX + WIN_W > cb.x + cb.width) popX = cb.x + cb.width - WIN_W;
  // Sotto non c'è posto (un tasto destro in fondo alla finestra, sugli avvisi): si apre sopra il punto.
  if (popY + WIN_H - MARGIN > cb.y + cb.height) {
    popY = Math.max(cb.y - MARGIN, cb.y + y - 6 - contentH - MARGIN);
  }
  return { x: Math.round(popX), y: Math.round(popY), width: WIN_W, height: WIN_H };
}

// ── La finestra, una per finestra madre ───────────────────────────────────
// Un blur entro questo tempo dalla comparsa può essere quello, in ritardo, della chiusura di prima (X11):
// conta solo se il fuoco non è tornato al menu.
const GRAZIA_BLUR_MS = 150;
// Se la pagina non conferma il vuoto disegnato, la finestra si nasconde lo stesso.
const TETTO_SVUOTA_MS = 120;

function statoDi(parent) {
  let s = stati.get(parent);
  if (!s) {
    s = { parent, win: null, pronta: false, attesa: null, aperto: false, giro: 0, scelta: null, richiesta: null, posa: null, mostratoAlle: 0, tetto: null, dopo: [] };
    stati.set(parent, s);
  }
  return s;
}

function invia(s, dati) {
  if (!s.win || s.win.isDestroyed()) return;
  if (!s.pronta) { s.attesa = dati; return; }
  try { s.win.webContents.send('popup-menu:voci', dati); } catch (_) {}
}

// Nasce nascosta col documento e il preload già caricati: all'apertura arrivano solo le voci.
function finestraDi(parent) {
  if (!parent || parent.isDestroyed()) return null;
  const s = statoDi(parent);
  if (s.win && !s.win.isDestroyed()) return s;
  const win = new BrowserWindow({
    parent,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    focusable: true,
    show: false,
    hasShadow: false,
    width: MENU_MIN_W + MARGIN * 2,
    height: 120,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      preload: path.join(__dirname, '..', 'preload', 'popup-preload.js'),
      // Da nascosta risponde come da visibile: la prima comparsa non aspetta un processo messo in secondo piano.
      backgroundThrottling: false,
    },
  });
  s.win = win;
  s.pronta = false;
  s.attesa = null;
  // Nei test la finestra madre è invisibile: il menu è una finestra a sé e comparirebbe da solo (test-window-mode.js).
  hideForTests(win);
  const wc = win.webContents;
  // Il menu prende il fuoco: senza, le scorciatoie di Filo lì dentro morirebbero.
  collegaScorciatoie(wc, parent);
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.once('did-finish-load', () => {
    if (s.win !== win) return;
    s.pronta = true;
    const d = s.attesa;
    s.attesa = null;
    if (d) invia(s, d);
  });
  wc.on('ipc-message', (_e, canale, a, b, c) => { if (s.win === win) dalMenu(s, canale, a, b, c); });
  // Un processo morto non risponde più: tenuta, la finestra lascerebbe la finestra madre senza menu fino al riavvio.
  // Si butta; il prossimo clic ne fa una nuova, e il menu che stava per comparire si riapre una volta sola.
  wc.on('render-process-gone', () => {
    nota('processo caduto');
    if (s.win !== win) return;
    const r = s.aperto && !win.isVisible() && s.richiesta && !s.richiesta.ripresa ? s.richiesta : null;
    // Il menu che si riapre da solo è la stessa ricerca: né una chiusura a vuoto né una seconda apertura.
    const ricerca = r ? s.ricerca : null;
    if (r) s.ricerca = null;
    clearTimeout(s.tetto);
    s.win = null;
    s.pronta = false;
    s.attesa = null;
    chiudi(s);
    if (!win.isDestroyed()) win.destroy();
    if (r && !parent.isDestroyed()) apri(parent, { ...r, ripresa: true, ricerca });
  });
  win.on('blur', () => sfocato(s, win));
  win.on('closed', () => {
    nota('closed', true);
    if (s.win !== win) return;
    clearTimeout(s.tetto);
    s.win = null;
    s.pronta = false;
    s.attesa = null;
    chiudi(s);
  });
  // Da filo://shell per stare nel processo della barra: un processo suo costava circa 90 MB.
  require('./processoDellaBarra').conLaBarra(parent, wc, INDIRIZZO, {
    libero: () => s.win === win && !s.aperto && !win.isVisible(),
    rifai: () => { nota('rifai'); win.destroy(); finestraDi(parent); },
  });
  return s;
}

function dalMenu(s, canale, a, b, c) {
  if (canale === 'popup-menu:pronto') {
    if (s.aperto && a === s.giro) mostra(s);
  } else if (canale === 'popup-menu:vuoto') {
    if (!s.aperto && a === s.giro) nascondi(s);
  } else if (canale === 'popup-menu:select') {
    // Una voce del menu di prima (cliccata mentre arrivava quello nuovo) non sceglie per lui.
    if (!s.aperto || b !== s.giro) return;
    const scelta = s.scelta;
    const ric = s.ricerca;
    if (ric && !ric.fatta) {
      ric.fatta = true;
      contaRicerca(s, 'scelta', { attesaMs: Date.now() - ric.t0, posizione: ric.posti.get(typeof a === 'string' ? a : '') || null });
    }
    // Prima si chiude: chi sceglie può riaprire subito il menu (il secondo livello di una voce a due zone).
    chiudi(s, { resta: c === true });
    if (scelta) { try { scelta(typeof a === 'string' ? a : ''); } catch (_) {} }
  } else if (canale === 'popup-menu:sotto') {
    if (s.aperto && b === s.giro && s.sotto) try { s.sotto(typeof a === 'string' ? a : ''); } catch (_) {}
  } else if (canale === 'popup-menu:close') {
    if (s.aperto && a === s.giro) chiudi(s);
  } else if (canale === 'popup-menu:fuori') {
    if (!s.aperto || a !== s.giro) return;
    const win = s.win;
    const cb = win && !win.isDestroyed() ? win.getContentBounds() : null;
    chiudi(s);
    if (cb && b && typeof b === 'object') ripetiSullaBarra(s.parent, cb.x + Number(b.x), cb.y + Number(b.y), Number(b.tasto));
  }
}

// Il clic caduto sul bordo del menu arriva a Filo dov'è stato dato, come in Chrome: la barra delle schede è sua. Sopra
// una pagina no: un clic vero dato a un sito è un gesto regalato (patterns/un-clic-vero-dato-a-una-pagina-e-un-gesto-regalato.md).
function ripetiSullaBarra(parent, sx, sy, tasto) {
  if (!parent || parent.isDestroyed() || !Number.isFinite(sx) || !Number.isFinite(sy)) return;
  const cb = parent.getContentBounds();
  const x = Math.round(sx - cb.x);
  const y = Math.round(sy - cb.y);
  if (x < 0 || y < 0 || x >= cb.width || y >= cb.height) return;
  let coperta = false;
  try {
    for (const v of parent.contentView.children) {
      if (typeof v.getVisible === 'function' && !v.getVisible()) continue;
      const r = v.getBounds();
      if (r.width > 0 && r.height > 0 && x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) { coperta = true; break; }
    }
  } catch (_) { coperta = true; }
  if (coperta) return;
  const button = tasto === 2 ? 'right' : tasto === 1 ? 'middle' : 'left';
  const wc = parent.webContents;
  try {
    wc.sendInputEvent({ type: 'mouseMove', x, y });
    wc.sendInputEvent({ type: 'mouseDown', x, y, button, clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x, y, button, clickCount: 1 });
  } catch (_) {}
}

function mostra(s) {
  const win = s.win;
  if (!win || win.isDestroyed() || !s.posa) return;
  clearTimeout(s.tetto);
  win.setBounds(s.posa);
  s.mostratoAlle = Date.now();
  win.show();
  try { win.webContents.focus(); } catch (_) {}
}

function nascondi(s) {
  clearTimeout(s.tetto);
  const win = s.win;
  if (win && !win.isDestroyed() && win.isVisible()) win.hide();
}

// `resta`: il menu è chiuso, ma le sue icone restano a schermo finché quella premuta mostra la conferma (#3136). La
// tastiera torna subito a Filo.
function chiudi(s, { resta = false } = {}) {
  if (!s.aperto) return;
  nota('chiudi', true);
  s.aperto = false;
  s.scelta = null;
  s.sotto = null;
  const ric = s.ricerca;
  s.ricerca = null;
  if (ric && !ric.fatta) contaRicerca(s, 'vuota');
  const n = ++s.giro;
  if (inVista === s) inVista = null;
  const win = s.win;
  if (win && !win.isDestroyed()) {
    // Si nasconde col vuoto già disegnato: nascosta col menu dentro, alla prossima comparsa lo rimostrerebbe per un istante.
    const svuota = () => {
      if (win.isDestroyed() || s.giro !== n) return;
      invia(s, { n, html: '' });
      if (win.isVisible()) s.tetto = setTimeout(() => { if (!s.aperto && s.giro === n) nascondi(s); }, TETTO_SVUOTA_MS);
    };
    clearTimeout(s.tetto);
    if (resta && win.isVisible()) {
      s.tetto = setTimeout(svuota, disposizione().RESTA_MS);
      if (win.isFocused() && s.parent && !s.parent.isDestroyed()) s.parent.focus();
    } else svuota();
  }
  // Per ultimi: chi aspettava la chiusura può riaprire un menu, e non va svuotato.
  const dopo = s.dopo.splice(0);
  for (const fn of dopo) { try { fn(); } catch (_) {} }
}

function sfocato(s, win) {
  nota(`blur aperto=${s.aperto} fuoco=${(() => { const f = BrowserWindow.getFocusedWindow(); return f && !f.isDestroyed() ? f.webContents.getURL().slice(0, 60) : 'nessuna'; })()} tutte=${BrowserWindow.getAllWindows().map((w) => (w.isVisible() ? 'V:' : 'h:') + w.webContents.getURL().slice(0, 34)).join(',')}`);
  // Ripresa, o ridata da poco: gliel'aveva tolta una pagina che si caricava, non l'utente (tabs/tastieraDiPrima.js).
  if (!s.aperto || s.win !== win || win.isFocused()) return;
  const giro = s.giro;
  const resta = GRAZIA_BLUR_MS - (Date.now() - Math.max(s.mostratoAlle, win._filoRidataAlle || 0));
  if (resta <= 0) { chiudi(s); return; }
  setTimeout(() => {
    if (s.aperto && s.giro === giro && !win.isDestroyed() && win.isVisible() && !win.isFocused()) chiudi(s);
  }, resta);
}

// Ogni menu a comparsa è un pannello dove si cerca una voce (#1461): apertura, scelta con l'attesa e il posto della
// voce fra quelle che si possono scegliere, chiusura senza scelta. Una regola sola qui, per tutti i menu che ci passano.
function contaRicerca(s, esito, extra = {}) {
  try {
    const C = globalThis.SN_CONTATORI_MAIN;
    if (C && typeof C.ricerca === 'function') C.ricerca('menu', { esito, ...extra }, { incognito: !!(s.parent && s.parent._filoIncognito) });
  } catch (_) {}
}

// Il valore che ogni voce manda (lo stesso di vociHTML) e il suo posto, da 1; la freccia di una voce a due zone vale la voce.
function postiDelleVoci(entries) {
  const posti = new Map();
  let n = 0;
  for (const e of entries || []) {
    if (!e || e.type === 'separator' || e.type === 'griglia' || e.disabled || e.info) continue;
    n += 1;
    const valore = e.action ? '@action:' + String(e.action) : String(e.url || '');
    if (!posti.has(valore)) posti.set(valore, n);
    if (e.subAction && !posti.has('@action:' + String(e.subAction))) posti.set('@action:' + String(e.subAction), n);
  }
  return posti;
}

// ── Mostra il menu ────────────────────────────────────────────────────────
// `sotto`: riceve il valore della voce su cui ci si ferma, prima della scelta.
function showPopupMenu(parentWin, entries, x, y, onSelect, { sotto = null } = {}) {
  if (!parentWin || parentWin.isDestroyed()) return;
  const voci = (Array.isArray(entries) ? entries : []).filter((e) => e && typeof e === 'object');
  // Senza voci non c'è niente da mostrare: la pagina risponderebbe col vuoto e il menu resterebbe «aperto» senza comparire.
  if (!voci.length) return;
  const { voci: unite, gruppi } = aGriglia(voci) ? conLeVarianti(voci) : { voci, gruppi: [] };
  const scelta = typeof onSelect === 'function' ? onSelect : null;
  // Il menu dell'icona che ne raccoglie altre: le sue voci, nello stesso punto, con la stessa scelta.
  const sceglie = scelta && gruppi.length ? (a) => {
    const k = typeof a === 'string' && a.startsWith('@action:' + VARIANTI) ? Number(a.slice(8 + VARIANTI.length)) : -1;
    if (gruppi[k]) showPopupMenu(parentWin, gruppi[k], x, y, onSelect);
    else scelta(a);
  } : scelta;
  apri(parentWin, { voci: unite, x: Number(x) || 0, y: Number(y) || 0, scelta: sceglie, sotto, ripresa: false });
}

// Le icone e il loro motore entrano nella finestra del menu solo con «resta un attimo» acceso: è l'unico momento in cui
// lì qualcosa si muove. Il clic arrivato prima chiude subito, come nell'altra forma.
let sorgenteMoto = null;
function caricaMoto(s) {
  const win = s.win;
  if (s.conMoto === win) return;
  // La pagina del menu può aspettare la barra delle schede: prima che arrivi, il motore finirebbe nel documento vuoto.
  if (!s.pronta) { win.webContents.once('did-finish-load', () => { if (s.win === win) caricaMoto(s); }); return; }
  s.conMoto = win;
  sorgenteMoto = sorgenteMoto || ['icons', 'iconeMoto'].map((f) => fs.readFileSync(path.join(__dirname, '..', 'shared', `${f}.js`), 'utf8')).join('\n;\n') + '\n;0';
  win.webContents.executeJavaScript(sorgenteMoto).catch((e) => console.error('[Filo] menu della finestra, icone ferme:', e && e.message));
}

function apri(parentWin, r) {
  if (inVista && inVista.parent !== parentWin) chiudi(inVista);
  const s = finestraDi(parentWin);
  if (!s) return;
  if (s.aperto) chiudi(s);
  const { voci } = r;
  s.richiesta = r;
  s.posa = posizione(parentWin, voci, r.x, r.y);
  s.giro++;
  nota('apri', true);
  s.aperto = true;
  s.scelta = r.scelta;
  s.sotto = r.sotto || null;
  s.mostratoAlle = Date.now();
  inVista = s;
  if (r.ripresa && r.ricerca) s.ricerca = r.ricerca;
  else {
    s.ricerca = { t0: Date.now(), posti: postiDelleVoci(voci), fatta: false };
    contaRicerca(s, 'aperta');
  }
  const resta = misure().chiusura === 'conferma';
  if (resta) caricaMoto(s);
  // La finestra compare quando la pagina conferma le voci nuove (popup-menu:pronto), mai con quelle di prima.
  invia(s, { n: s.giro, resta, html: vociHTML(voci), scuro: !!nativeTheme.shouldUseDarkColors, vars: require('./movimento').variabili() });
}

// La finestra madre è pronta: il menu nasce adesso, così il primo clic lo trova già caricato.
function preparaMenu(parentWin) {
  finestraDi(parentWin);
}

// Il menu aperto sopra questa finestra, se c'è: la carta di anteprima delle schede non gli si apre sotto.
function menuAperto(parentWin) {
  const s = parentWin ? stati.get(parentWin) : null;
  return s && s.aperto && s.win && !s.win.isDestroyed() ? s.win : null;
}

function chiudiMenu(parentWin) {
  const s = parentWin ? stati.get(parentWin) : null;
  if (s) chiudi(s);
}

// `fn` alla chiusura del menu di questa finestra (subito, se non è aperto).
function quandoChiuso(parentWin, fn) {
  const s = parentWin ? stati.get(parentWin) : null;
  if (!s || !s.aperto) { fn(); return; }
  s.dopo.push(fn);
}

// ── Il documento ──────────────────────────────────────────────────────────
// Il menu prende la tastiera appena si apre: Esc lo chiude, le frecce scelgono la voce e Invio la esegue.
// Le voci arrivano dal main (popup-menu:voci); `giro` accompagna ogni scelta, così il main scarta quelle di un menu passato.
let scriptMenu = null;
const SCRIPT_MENU = () => scriptMenu || (scriptMenu = `(() => {
  const api = window.popupApi;
  let giro = 0;
  let resta = false;
  let i = -1;
  const voci = () => [...document.querySelectorAll('button.item')];
  // Nel menu a icone la riga fissa dice l'icona sotto il puntatore o col fuoco; senza, la cosa cliccata (data-riposo),
  // più tenue. Al passaggio (#3069.3) compare solo su un'icona, nel posto vuoto che la finestra le tiene. Quando
  // mostrarla e richiuderla lo decide la regola dei menu delle pagine, portata qui col suo sorgente (#3069.1).
  const seguiIlNome = ${disposizione().seguiIlNome.toString()};
  let ultima = null;
  let perRiga = null;
  // Il menu è largo quanto le icone: un nome che non ci sta perde l'oggetto, poi il tasto, e si legge intero al passaggio.
  const scriviNome = (r, el) => {
    const detto = el.dataset.nome;
    r.textContent = detto;
    r.classList.remove('riposo');
    r.title = '';
    let forme = [];
    try { forme = JSON.parse(el.dataset.forme || '[]'); } catch (_) {}
    for (const f of forme) {
      if (r.scrollWidth <= r.clientWidth + 0.5) break;
      r.textContent = f;
    }
    if (r.textContent !== detto) r.title = detto;
  };
  const nome = (el) => {
    const riga = document.querySelector('.nome');
    if (!riga) return;
    if (riga !== ultima) {
      ultima = riga;
      const menu = riga.closest('.menu');
      perRiga = seguiIlNome(!!menu && menu.classList.contains('al-passaggio'), {
        apri: () => menu.classList.add('con-nome'),
        chiudi: () => menu.classList.remove('con-nome'),
        scrivi: (c) => scriviNome(riga, c),
        riposo: () => {
          riga.textContent = riga.dataset.riposo || '';
          riga.classList.add('riposo');
          riga.title = riga.dataset.riposo || '';
        },
      });
    }
    perRiga(el && el.dataset && el.dataset.nome ? el : null);
  };
  // La voce scelta dal puntatore (colMouse) se ne va con lui; quella scelta da tastiera resta.
  let colMouse = false;
  // Passare sopra una voce non è fermarcisi: scorrendo il menu si farebbero nascere tutte le sue pagine.
  let sosta = null;
  const fermo = (b) => {
    clearTimeout(sosta);
    if (b && api && api.sotto && b.dataset.v) sosta = setTimeout(() => api.sotto(b.dataset.v, giro), 60);
  };
  const segna = (n, daMouse = false) => {
    const v = voci();
    if (!v.length) return;
    i = n < 0 ? -1 : n % v.length;
    colMouse = daMouse && i >= 0;
    v.forEach((b, k) => b.classList.toggle('attiva', k === i));
    fermo(i >= 0 ? v[i] : null);
    if (i >= 0) { v[i].focus(); nome(v[i]); }
    else if (document.activeElement) document.activeElement.blur();
  };
  // Il nome segue il puntatore: un'icona, anche spenta, lo dice; il bordo vuoto e l'uscita dalla finestra lo tolgono.
  let sotto;
  const seguiIlPuntatore = (e) => {
    const b = e.target.closest && e.target.closest('button.item');
    const k = b ? voci().indexOf(b) : -1;
    const c = (e.target.closest && e.target.closest('[data-nome]')) || null;
    if (k === i && c === sotto) return;
    sotto = c;
    if (k !== i) segna(k, true);
    nome(c);
  };
  document.addEventListener('mouseover', seguiIlPuntatore);
  document.addEventListener('mousemove', seguiIlPuntatore);
  document.documentElement.addEventListener('mouseleave', () => {
    sotto = null;
    if (colMouse) segna(-1);
    nome(i >= 0 ? voci()[i] : null);
  });
  // Il tasto destro su un'icona con le varianti apre le sue scelte (come la freccia delle voci a due zone).
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const c = e.target.closest && e.target.closest('[data-sub]');
    if (c && api) api.select(c.dataset.sub, giro);
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-v]');
    if (b && api) api.select(b.dataset.v, giro, resta && b.matches('.cella') && !!window.SN_MOTO && window.SN_MOTO.conferma(b));
  });
  // Il bordo trasparente dell'ombra non è del menu: il clic lì è per quello che si vede sotto (#2382).
  document.addEventListener('mousedown', (e) => {
    if (e.target.closest && e.target.closest('.menu')) return;
    e.preventDefault();
    if (api && api.fuori) api.fuori(giro, e.clientX, e.clientY, e.button);
  });
  document.addEventListener('keydown', (e) => {
    const n = voci().length;
    const griglia = document.querySelector('.griglia');
    if (griglia && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const col = Math.max(1, getComputedStyle(griglia).gridTemplateColumns.split(' ').length);
      const celle = [...griglia.querySelectorAll('.cella')];
      const qui = i >= 0 ? celle.indexOf(voci()[i]) : -1;
      // Frecce nella griglia: le celle spente contano per la posizione, il fuoco va alla voce più vicina che si può usare.
      const verso = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: col, ArrowUp: -col }[e.key];
      // Le righe di testo sotto la griglia: ci si scende dall'ultima fila, e lì su e giù vanno in fila.
      const riga = document.querySelector('button.item.riga');
      if (riga && verso === col && qui >= 0 && qui + col >= celle.length) { e.preventDefault(); segna(voci().indexOf(riga)); return; }
      const suRiga = i >= 0 && qui < 0;
      if (suRiga && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); return; }
      if (verso !== undefined && !suRiga) {
        e.preventDefault();
        // Senza fuoco: avanti è la prima voce, indietro l'ultima.
        if (qui < 0) { segna(verso > 0 ? 0 : n - 1); return; }
        let k = qui;
        for (let giri = 0; giri < celle.length; giri++) {
          k = (k + verso + celle.length) % celle.length;
          const j = voci().indexOf(celle[k]);
          if (j >= 0) { segna(j); return; }
        }
        return;
      }
      const t = e.key.length === 1 ? e.key.toLowerCase().replace(/[^a-z0-9]/g, '') : '';
      const c = t ? griglia.querySelector('[data-tasto="' + t + '"]') : null;
      if (c) { e.preventDefault(); c.click(); return; }
      if ((e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) && i >= 0 && voci()[i].dataset.sub) {
        e.preventDefault();
        if (api) api.select(voci()[i].dataset.sub, giro);
        return;
      }
    }
    const passo = { ArrowDown: i + 1, ArrowUp: (i < 0 ? n : i) - 1 + n, Home: 0, End: n - 1 }[e.key];
    if (e.key === 'Escape') { if (api) api.close(giro); }
    else if (passo !== undefined) segna(passo);
    else if (e.key === 'ArrowRight' && i >= 0) {
      const sotto = voci()[i].parentElement.querySelector('.subarrow');
      if (!sotto) return;
      sotto.click();
    } else return;
    e.preventDefault();
  });
  if (!api || !api.onVoci) return;
  api.onVoci((d) => {
    giro = (d && Number(d.n)) || 0;
    i = -1;
    resta = !!(d && d.resta);
    document.documentElement.classList.toggle('scuro', !!(d && d.scuro));
    for (const [k, v] of Object.entries((d && d.vars) || {})) {
      if (/^--sn-[a-z-]+$/.test(k) && /^(?:[0-9.]+|[a-z]+)$/.test(String(v))) document.documentElement.style.setProperty(k, String(v));
    }
    const prima = document.querySelector('.menu');
    if (prima) prima.remove();
    if (d && d.html) {
      const m = document.createElement('div');
      m.className = 'menu';
      m.innerHTML = d.html;
      if (m.querySelector('.nome[data-al-passaggio]')) m.classList.add('al-passaggio');
      document.body.prepend(m);
      // Una voce tagliata dal bordo (il nome di un sito, di una cartella) si legge intera al passaggio.
      for (const l of m.querySelectorAll('.item .lbl')) if (l.scrollWidth > l.clientWidth + 1) l.closest('.item').title = l.textContent;
      api.pronto(giro);
      return;
    }
    const n = giro;
    requestAnimationFrame(() => requestAnimationFrame(() => api.vuoto(n)));
  });
})();`);

const ESCAPE = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' };
const testoHTML = (v) => String(v == null ? '' : v).replace(/[<>&"']/g, (ch) => ESCAPE[ch]);

// ── Il menu a icone (#2555): `{ type: 'griglia' }` in testa lo chiede. Ogni cella si costruisce dall'elenco unico
// delle azioni come il tasto destro delle pagine (#2555.2): icona e tasto dal verbo (`verbo`, o quello che l'etichetta
// nomina), la riga del nome «nome · oggetto · tasto», grandezza e icone per riga dalle Preferenze. Restano testo le
// righe che informano (`info: true`) e i dati (`dato: true`, o con `hint`). Regole: patterns/il-tasto-destro-e-a-icone.md.
const RIGA_NOME_H = 28;
const RIGA_INFO_H = 26;
const RIGA_INFO_A_CAPO_H = 15;
let aspetto = null;
// Le Preferenze del tasto destro (grandezza delle icone, icone per riga): le segue a ogni cambio, come il movimento.
function segui(settings) {
  try { aspetto = globalThis.SN_CONST.opzioniMenuIcone(settings && settings.menuIcone); } catch (_) { aspetto = null; }
}
function misure() {
  const a = aspetto || (globalThis.SN_CONST && globalThis.SN_CONST.opzioniMenuIcone ? globalThis.SN_CONST.opzioniMenuIcone({}) : null)
    || { icona: 20, colonne: 6, nome: 'sempre', chiusura: 'subito' };
  return { ...a, cella: disposizione().cellaDelMenu(a.icona) };
}
const aGriglia = (entries) => !!(entries && entries[0] && entries[0].type === 'griglia');
function iconaGriglia(nome, px) {
  try {
    if (!globalThis.SN_ICONS) require('../shared/icons.js');
    const f = globalThis.SN_ICONS && Object.prototype.hasOwnProperty.call(globalThis.SN_ICONS, nome) ? globalThis.SN_ICONS[nome] : null;
    const svg = typeof f === 'function' ? f(px) : '';
    if (typeof svg === 'string' && svg.startsWith('<svg')) return svg;
  } catch (_) {}
  return iconSvg(nome, px);
}
function disposizione() {
  if (!globalThis.SN_DISPOSIZIONE_ICONE) require('../shared/disposizioneIcone.js');
  return globalThis.SN_DISPOSIZIONE_ICONE;
}
// Un dato con la sua azione detta a parole (i permessi del sito, #2087; le pagine di Indietro) resta riga di testo.
const eCella = (e) => !!e && e.type !== 'separator' && e.type !== 'griglia' && !e.info && !((e.hint || e.dato) && !e.disabled);
function cellaDi(e, D) {
  // Una voce col suo `nome` (le icone della barra, voceDellIcona) si dice da sé: niente verbo indovinato dall'etichetta.
  const dichiarato = Object.prototype.hasOwnProperty.call(D.VERBI, e.verbo) ? e.verbo : '';
  const s = typeof e.nome === 'string' && e.nome
    ? { verbo: dichiarato, nome: e.nome, oggetto: String(e.oggetto || ''), tasto: String(e.tasto || ''), icona: dichiarato ? D.VERBI[dichiarato].icona : 'list' }
    : D.voceScritta({ label: e.label, verbo: e.verbo, oggetto: e.oggetto });
  // `icon` di chi scrive dice uno stato (Sblocca, l'audio muto); senza, l'icona del verbo, e quella generica a chi non ne ha.
  return { e, icona: e.icon || (s ? s.icona : 'list'), nome: s ? s.nome : String(e.label || ''),
    oggetto: s ? s.oggetto : String(e.oggetto || ''), tasto: s ? s.tasto : '', disabled: !!e.disabled, verbo: s ? s.verbo : '' };
}

// Le voci con lo stesso disegno («Sblocca e chiudi» e «Chiudi» di un avviso) sono un'icona sola, con la regola del tasto
// destro delle pagine (D.unDisegnoUnIcona). Una voce col suo secondo livello (`subAction`) non ne raccoglie altre.
const VARIANTI = '__varianti:';
function conLeVarianti(entries) {
  const D = disposizione();
  const celle = entries.filter(eCella);
  // L'icona del gruppo sta al posto della prima voce che ne fa parte, come nelle pagine.
  const alPosto = new Map();
  const via = new Set();
  const gruppi = [];
  // Un nome che la libreria non disegna è l'icona generica, come nelle pagine.
  const disegno = (e) => { const i = e.subAction ? '' : cellaDi(e, D).icona; return i && iconaGriglia(i, 16) ? i : ''; };
  for (const g of D.unDisegnoUnIcona(celle, { disegno })) {
    if (!g.altre.length) continue;
    const membri = new Set([g.prima, ...g.altre]);
    const primo = entries.find((e) => membri.has(e));
    alPosto.set(primo, { ...g.prima, subAction: VARIANTI + gruppi.length });
    gruppi.push(g.altre);
    for (const e of membri) if (e !== primo) via.add(e);
  }
  const voci = entries.filter((e) => !via.has(e)).map((e) => alPosto.get(e) || e);
  return { voci, gruppi };
}

function partiDellaGriglia(entries) {
  const celle = [];
  const info = [];
  const righe = [];
  for (const e of entries || []) {
    if (!e || e.type === 'separator' || e.type === 'griglia') continue;
    if (e.info) info.push(e);
    else if (!eCella(e)) righe.push(e);
    else celle.push(e);
  }
  const D = disposizione();
  const voci = celle.map((e) => cellaDi(e, D));
  D.tastiUnici(voci);
  const m = misure();
  const n = Math.max(1, voci.length);
  const colonne = D.colonneDelMenu(n, m.colonne);
  return { voci, info, righe, colonne, file: Math.ceil(n / colonne), m };
}
const dettoDi = (v) => disposizione().rigaDelNome(v);
// A riposo la riga del nome dice la cosa cliccata, come nelle pagine (#3069.2): `di` il suo nome (il titolo della
// scheda, il nome dell'icona); senza, la frase di `oggetto`, una chiave delle frasi dell'elenco unico.
function aRiposo(entries) {
  const g = aGriglia(entries) ? entries[0] : null;
  const O = disposizione().OGGETTI;
  const frase = g && typeof g.oggetto === 'string' && Object.prototype.hasOwnProperty.call(O, g.oggetto) ? O[g.oggetto] : '';
  const di = g && typeof g.di === 'string' ? g.di.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim() : '';
  // `url`: `di` è il titolo di una pagina, e si dice come sul tasto destro dentro la pagina (senza «- YouTube»).
  if (g && typeof g.url === 'string' && g.url) {
    let host = '';
    try { host = new URL(g.url).hostname; } catch (_) {}
    const pagina = disposizione().dettoARiposo({ tipo: 'pagina', titolo: di, host, url: g.url });
    if (pagina) return pagina;
  }
  return di || frase;
}
// «Solo al passaggio» (#3069.3): a riposo la riga non c'è, e la finestra tiene vuoto sopra il menu il posto dove cresce.
const alPassaggio = () => misure().nome === 'passaggio';
const NOME_H = RIGA_NOME_H - 6;
function misuraGriglia(entries) {
  const p = partiDellaGriglia(entries);
  // Larga quanto le icone, al più quanto il nome nudo più lungo o la riga che informa (#3069.1): oggetto, tasto e riga a
  // riposo si accorciano (formeDelNome). Una cella porta con sé i 2 px di spazio fra le celle (#2555.3).
  const larghezza = Math.max(p.colonne * (p.m.cella + 2) + 24,
    ...p.voci.map((v) => 28 + Math.ceil(String(v.nome || '').length * 7)),
    ...p.info.map((e) => 28 + Math.ceil(String(e.label || '').length * 7.2)),
    p.righe.length ? computeMenuWidth(p.righe) : 0);
  const larga = Math.min(MENU_MAX_W, larghezza);
  // Una riga che informa più lunga del menu va a capo (a cosa serve un permesso, #586.1): l'altezza conta ogni sua riga.
  const aCapo = p.info.reduce((n, e) => n + Math.max(0, Math.ceil((String(e.label || '').length * 7.2) / (larga - 28)) - 1), 0);
  return { larghezza: larga,
    altezza: p.file * (p.m.cella + 2) + RIGA_NOME_H + p.info.length * RIGA_INFO_H + aCapo * RIGA_INFO_A_CAPO_H + p.righe.length * ITEM_H + 8 };
}
function grigliaHTML(entries) {
  const { voci, info, righe, colonne, m } = partiDellaGriglia(entries);
  // Tagliata dal bordo del menu si legge intera passandoci sopra.
  const riposo = testoHTML(aRiposo(entries));
  const passaggio = m.nome === 'passaggio' ? ' data-al-passaggio="1"' : '';
  let html = `<div class="nome riposo" aria-live="polite" data-riposo="${riposo}" title="${riposo}"${passaggio}>${riposo}</div><div class="griglia" style="grid-template-columns:repeat(${colonne},${m.cella}px);--cella:${m.cella}px;--icona:${m.icona}px">`;
  voci.forEach((v) => {
    const e = v.e;
    const nome = testoHTML(e.label || '');
    const detto = testoHTML(dettoDi(v));
    const forme = ` data-forme="${testoHTML(JSON.stringify(disposizione().formeDelNome(v)))}"`;
    const verbo = v.verbo ? ` data-verbo="${testoHTML(v.verbo)}"` : '';
    const ico = iconaGriglia(v.icona, m.icona) || iconaGriglia('list', m.icona);
    // Il nome resta nel documento ma non si disegna: lo dicono l'etichetta accessibile e la riga del nome.
    const lbl = `<span class="lbl" hidden>${nome}</span>`;
    if (e.disabled) {
      html += `<div class="item disabled cella spenta" role="img" aria-label="${nome}" data-nome="${detto}"${forme}${verbo}><span class="ico">${ico}</span>${lbl}</div>`;
      return;
    }
    const valore = e.action ? '@action:' + String(e.action) : String(e.url || '');
    const sub = e.subAction ? ` data-sub="${testoHTML('@action:' + String(e.subAction))}"` : '';
    html += `<button class="item cella" data-v="${testoHTML(valore)}" aria-label="${nome}"` +
      ` data-nome="${detto}"${forme} data-tasto="${testoHTML(v.tasto)}"${verbo}${sub}><span class="ico">${ico}</span>${lbl}</button>`;
  });
  html += '</div>';
  for (const e of info) html += `<div class="item disabled info">${testoHTML(e.label || '')}</div>`;
  for (const e of righe) {
    const ico = iconSvg(e.icon, 16);
    const valore = e.action ? '@action:' + String(e.action) : String(e.url || '');
    html += `<button class="item riga" data-v="${testoHTML(valore)}">${ico ? `<span class="ico">${ico}</span>` : ''}` +
      `<span class="lbl">${testoHTML(e.label || '')}</span>${e.hint ? `<span class="hint">${testoHTML(e.hint)}</span>` : ''}</button>`;
  }
  return html;
}

function vociHTML(entries) {
  if (aGriglia(entries)) return grigliaHTML(entries);
  let items = '';
  for (const e of entries || []) {
    if (!e) continue;
    if (e.type === 'separator') {
      items += '<div class="sep"></div>';
      continue;
    }
    const ico = iconSvg(e.icon, 16);
    // Niente colonna icona vuota: spingeva a destra le voci senza icona (l'email dell'account, feedback alpha).
    const icoSpan = ico ? `<span class="ico">${ico}</span>` : '';
    const label = testoHTML(e.label || '');
    if (e.disabled) {
      const cls = ico ? 'item disabled' : 'item disabled centered';
      items += `<div class="${cls}">${icoSpan}<span class="lbl">${label}</span></div>`;
      continue;
    }
    // `url` apre una scheda, `action` torna al chiamante: il prefisso le tiene distinte.
    const valore = e.action ? '@action:' + String(e.action) : String(e.url || '');
    // `hint`: una o due parole su cosa fa il clic, scritte in fondo alla riga solo all'hover (le righe dei permessi, #2087).
    const hint = e.hint ? `<span class="hint">${testoHTML(e.hint)}</span>` : '';
    const main = `<button class="item" data-v="${testoHTML(valore)}">${icoSpan}<span class="lbl">${label}</span>${hint}</button>`;
    if (e.subAction) {
      // Voce a due zone: il corpo esegue `action`, la freccia manda `subAction` e il chiamante riapre col secondo livello.
      items += `<div class="row">${main}` +
        `<button class="subarrow" aria-label="Altre opzioni" data-v="${testoHTML('@action:' + String(e.subAction))}">` +
        `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" ` +
        `fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ` +
        `stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></button></div>`;
    } else {
      items += main;
    }
  }
  return items;
}

function stile(margin) {
  return `*{margin:0;padding:0;box-sizing:border-box}
:root{--bg:rgba(248,246,240,0.98);--fg:#1a1918;--muted:#6e6b63;--border:#e0dcd4;--sn-ombra:calc(var(--sn-shadow-opacity, 0.18) / 0.18)}
:root.scuro{--bg:rgba(30,29,27,0.98);--fg:#e5e3dc;--muted:#8a8780;--border:#3a3835}
html,body{background:transparent;overflow:hidden;height:100%}
.menu{
  margin:${margin}px;
  background:var(--bg);
  border:1px solid var(--border);
  border-radius:8px;
  box-shadow:0 4px 20px rgba(0,0,0,calc(0.20 * var(--sn-ombra, 1)));
  padding:4px 0;
  font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;
  font-size:13px;
  color:var(--fg);
  backdrop-filter:blur(8px);
  animation:fadeIn calc(100ms * var(--sn-motion, 1)) ease-out;
}
@keyframes fadeIn{
  from{opacity:0;transform:translateY(-3px)}
  to{opacity:1;transform:translateY(0)}
}
.item{
  all:unset;box-sizing:border-box;
  display:flex;align-items:center;gap:10px;
  width:100%;padding:8px 14px;
  cursor:pointer;color:var(--fg);
  font-family:inherit;font-size:13px;line-height:1.2;
}
.item:hover,.item.attiva{background:rgba(196,90,59,0.12)}
.item.disabled{color:var(--muted);cursor:default;font-size:12px}
.item.disabled:hover{background:transparent}
.item.centered{justify-content:center;text-align:center}
.ico{
  width:18px;height:18px;flex:0 0 18px;
  display:inline-flex;align-items:center;justify-content:center;
  color:rgba(196,90,59,0.85);
}
.lbl{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.item.centered .lbl{flex:0 1 auto}
.hint{flex:0 0 auto;color:var(--muted);font-size:12px;opacity:0;transition:opacity calc(100ms * var(--sn-motion, 1))}
.item:hover .hint,.item:focus-visible .hint,.item.attiva .hint{opacity:1}
.sep{height:1px;background:var(--border);margin:4px 8px}
.row{display:flex;align-items:stretch}
.row .item{flex:1;min-width:0}
.subarrow{
  all:unset;box-sizing:border-box;
  display:inline-flex;align-items:center;justify-content:center;
  flex:0 0 30px;cursor:pointer;color:var(--muted);
}
.subarrow:hover{background:rgba(196,90,59,0.12);color:rgba(196,90,59,0.95)}
.griglia{display:grid;gap:2px;padding:0 8px 4px;justify-content:center}
.menu.al-passaggio{margin-top:${margin + NOME_H}px}
.menu.al-passaggio .nome{display:none}
.menu.al-passaggio.con-nome{margin-top:${margin}px}
.menu.al-passaggio.con-nome .nome{display:block}
.cella{width:var(--cella,34px);height:var(--cella,34px);padding:0;justify-content:center;border-radius:6px;position:relative}
.cella .ico{width:var(--icona,18px);height:var(--icona,18px);flex:0 0 var(--icona,18px);color:var(--fg)}
.cella.attiva .ico,.cella:hover .ico{color:rgba(196,90,59,0.95)}
.cella.spenta{display:flex;align-items:center;opacity:.35;padding:0}
.cella .lbl[hidden]{display:none}
.nome{padding:5px 12px 3px;height:${RIGA_NOME_H - 6}px;font-size:12px;line-height:${RIGA_NOME_H - 14}px;color:var(--fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nome.riposo{color:var(--muted)}
.info{padding:5px 14px;border-top:1px solid var(--border)}`;
}

// Lo stesso documento della finestra riusata, già con le voci: lo usano gli spec che ne misurano il layout.
function buildHTML(entries, isDark, margin = MARGIN) {
  const html = entries && entries.length ? vociHTML(entries) : '';
  const voci = html ? `<div class="menu${html.includes('data-al-passaggio="1"') ? ' al-passaggio' : ''}">${html}</div>` : '';
  return `<!DOCTYPE html><html${isDark ? ' class="scuro"' : ''}><head><meta charset="utf-8"><style>${stile(margin)}</style></head>` +
    `<body>${voci}<script>${SCRIPT_MENU()}</script></body></html>`;
}

// Il documento all'indirizzo INDIRIZZO (protocol.js): gira solo il suo script, riconosciuto dall'impronta.
function risposta() {
  const impronta = createHash('sha256').update(SCRIPT_MENU(), 'utf8').digest('base64');
  return new Response(buildHTML([], false), { headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${impronta}'`,
  } });
}

module.exports = { risposta, showPopupMenu, preparaMenu, buildHTML, computeMenuWidth, menuAperto, chiudiMenu, quandoChiuso, segui, conLeVarianti,
  posizioneDelMenu: posizione };
