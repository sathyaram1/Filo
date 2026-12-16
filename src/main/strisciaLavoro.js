// La striscia del lavoro fuori da Filo (#782): sopra le altre finestre, lontana da quella che Filo tocca, con l'ultima
// azione, il passo e lo stop. Non prende mai il fuoco e non finisce nelle catture: il driver fotografa il desktop.
// Lo stato lo tiene services/altreApp/lavoroFuori.js; qui solo la finestra e la scorciatoia globale.
'use strict';

const path = require('node:path');

// Sta fra i riquadri: è uno strato sopra le finestre, non una pagina che si apre in una scheda.
const PAGINA = 'filo://riquadri/striscia.html';
const LARGHEZZA = 460;
const ALTEZZA = 44;
const MARGINE = 12;
// Lo stop vale anche con Filo dietro le altre finestre: è l'unico tasto globale, e solo mentre la striscia è a schermo.
const ACCEL_STOP = 'CommandOrControl+Shift+Space';

let win = null;
let tastoPreso = false;
let ultimo = null;

const sovrappone = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** Il posto della striscia nell'area dello schermo: il primo bordo che non copre la finestra toccata (in alto, in basso,
 *  poi gli angoli), o quello che la copre meno. */
function bordoLibero(area, finestra, larghezza = LARGHEZZA, altezza = ALTEZZA) {
  const w = Math.min(larghezza, Math.max(120, area.w - 2 * MARGINE));
  const cx = Math.round(area.x + (area.w - w) / 2);
  const candidati = [
    { x: cx, y: area.y + MARGINE },
    { x: cx, y: area.y + area.h - altezza - MARGINE },
    { x: area.x + area.w - w - MARGINE, y: area.y + MARGINE },
    { x: area.x + MARGINE, y: area.y + MARGINE },
    { x: area.x + area.w - w - MARGINE, y: area.y + area.h - altezza - MARGINE },
    { x: area.x + MARGINE, y: area.y + area.h - altezza - MARGINE },
  ].map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), w, h: altezza }));
  if (!finestra) return candidati[0];
  let meglio = candidati[0];
  let minimo = Infinity;
  for (const c of candidati) {
    const s = sovrappone(c, finestra);
    if (s === 0) return c;
    if (s < minimo) { minimo = s; meglio = c; }
  }
  return meglio;
}

// Il nome sulla tastiera di chi legge (Cmd su Mac); senza la regola dei tasti il nome non si scrive.
function etichettaStop(piattaforma) {
  return globalThis.SN_TASTI ? globalThis.SN_TASTI.etichetta('Ctrl+Shift+Spazio', piattaforma) : '';
}

function areaPer(posizione) {
  const { screen } = require('electron');
  const d = posizione ? screen.getDisplayMatching({ x: posizione.x, y: posizione.y, width: posizione.w, height: posizione.h }) : screen.getPrimaryDisplay();
  const a = (d && d.workArea) || { x: 0, y: 0, width: 1280, height: 800 };
  return { x: a.x, y: a.y, w: a.width, h: a.height };
}

function finestra() {
  if (win && !win.isDestroyed()) return win;
  const { BrowserWindow } = require('electron');
  win = new BrowserWindow({
    width: LARGHEZZA, height: ALTEZZA, show: false, frame: false, transparent: true, resizable: false, maximizable: false,
    minimizable: false, fullscreenable: false, skipTaskbar: true, focusable: false, hasShadow: false, title: 'Filo al lavoro',
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'striscia-preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false,
    },
  });
  try { require('./test-window-mode').hideForTests(win); } catch (_) {}
  win.setAlwaysOnTop(true, 'screen-saver');
  try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); } catch (_) {}
  try { win.setContentProtection(true); } catch (_) {}
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.on('ipc-message', (_e, canale) => { if (canale === 'striscia:ferma') fermaDaQui(); });
  wc.on('did-finish-load', () => { if (ultimo) invia(ultimo); });
  win.on('closed', () => { win = null; });
  wc.loadURL(PAGINA).catch(() => {});
  return win;
}

// Il tasto della striscia e la scorciatoia: la stessa strada del quadrato della chat (lavoroFuori.ferma → fermaFiloChat).
function fermaDaQui() {
  return require('./services/altreApp/lavoroFuori').ferma();
}

async function invia(stato) {
  let tema = null;
  try { tema = require('./confermeSopraPagina').temaDi((await globalThis.SN_STORAGE.getSettings()) || {}); } catch (_) {}
  try { if (win && !win.isDestroyed()) win.webContents.send('striscia:stato', { ...stato, tasto: tastoPreso ? etichettaStop() : '', tema }); } catch (_) {}
}

function prendiTasto() {
  if (tastoPreso) return;
  try {
    const { globalShortcut } = require('electron');
    // Scritto per esteso: la sentinella delle scorciatoie di sistema legge il tasto da qui (ACCEL_STOP).
    tastoPreso = globalShortcut.register('CommandOrControl+Shift+Space', () => fermaDaQui());
  } catch (_) { tastoPreso = false; }
}
function lasciaTasto() {
  if (!tastoPreso) return;
  tastoPreso = false;
  try { require('electron').globalShortcut.unregister(ACCEL_STOP); } catch (_) {}
}

/** { passo, testo, applicazione, fermato, posizione } */
function mostra(stato) {
  const w = finestra();
  if (stato.fermato) lasciaTasto(); else prendiTasto();
  ultimo = { passo: stato.passo, testo: stato.testo, applicazione: stato.applicazione, fermato: !!stato.fermato };
  const p = bordoLibero(areaPer(stato.posizione), stato.posizione || null);
  w.setBounds({ x: p.x, y: p.y, width: p.w, height: p.h });
  invia(ultimo);
  if (!w.isVisible()) w.showInactive();
}

// Tema e colori cambiati mentre la striscia è a schermo: cambia anche lei.
function seguiTema(s) {
  if (!ultimo || !win || win.isDestroyed()) return;
  try { win.webContents.send('striscia:stato', { ...ultimo, tasto: tastoPreso ? etichettaStop() : '', tema: require('./confermeSopraPagina').temaDi(s || {}) }); } catch (_) {}
}

function nascondi() {
  lasciaTasto();
  ultimo = null;
  if (win && !win.isDestroyed() && win.isVisible()) win.hide();
}

module.exports = {
  mostra, nascondi, seguiTema, bordoLibero, fermaDaQui, etichettaStop, ACCEL_STOP, LARGHEZZA, ALTEZZA, allUscita: nascondi,
  tastoPreso: () => tastoPreso,
};
// Le prove premono la scorciatoia chiamando il suo gestore: un tasto globale non si simula dalla pagina.
globalThis.SN_STRISCIA_LAVORO = module.exports;
