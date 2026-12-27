// Lo sfondo che finestre e schede mostrano prima che la pagina disegni (#3179): il colore del tema in vigore, token
// compresi, e il tema da dare alla pagina interna prima del primo disegno. Il tema lo decidono theme.css e themeTokens.js.
// Un sito torna al bianco al commit: senza, quello che non dichiara uno sfondo avrebbe testo nero sul tema scuro.

const SFONDO_SITI = '#ffffff';
// La finestra incognito ha il viola della sua shell (shell.css, html[data-incognito]), non il colore delle pagine.
const SFONDO_FINESTRA_INCOGNITO = '#1f1b2e';

let impostazioni = null;
let temaDiSistemaSeguito = false;
const viste = new Set();
const TRASPARENTE = '#00000000';
const scoperte = new WeakSet();

function nativeTheme() {
  try { return require('electron').nativeTheme; } catch (_) { return null; }
}

function scuroDiSistema() {
  const nt = nativeTheme();
  return !!(nt && nt.shouldUseDarkColors);
}

function temaRisolto(s = impostazioni, scuro = scuroDiSistema()) {
  const t = s && s.theme;
  if (t === 'dark' || t === 'light') return t;
  return scuro ? 'dark' : 'light';
}

// `#rrggbb` opaco: Electron legge `#aarrggbb` dove il CSS scrive `#rrggbbaa`, e un'alfa lascerebbe trasparire la finestra.
function colore(s = impostazioni, scuro = scuroDiSistema()) {
  const T = globalThis.SN_THEME_TOKENS;
  const tema = temaRisolto(s, scuro);
  const tokens = s && s.themeTokens && typeof s.themeTokens === 'object' ? s.themeTokens : {};
  const terna = T && T.toRgbTriplet(T.effectiveValue('background', tokens, tema));
  if (!terna) return SFONDO_SITI;
  return '#' + terna.split(',').map((n) => Number(n).toString(16).padStart(2, '0')).join('');
}

// Il colore per una vista che mostra `url`: il tema finché non c'è pagina o la pagina è di Filo, il bianco per un sito.
function coloreDellaVista(url, s = impostazioni, scuro = scuroDiSistema()) {
  const u = String(url || '');
  return !u || /^filo:/i.test(u) ? colore(s, scuro) : SFONDO_SITI;
}

function coloreDellaFinestra(win, s = impostazioni, scuro = scuroDiSistema()) {
  return win && win._filoIncognito ? SFONDO_FINESTRA_INCOGNITO : colore(s, scuro);
}

function applica(view) {
  let wc = null;
  try { wc = view.webContents; } catch (_) {}
  if (!wc || wc.isDestroyed()) { viste.delete(view); return; }
  let url = '';
  try { url = wc.getURL(); } catch (_) {}
  const c = scoperte.has(view) ? TRASPARENTE : coloreDellaVista(url);
  if (view._filoSfondo === c) return;
  try { view.setBackgroundColor(c); view._filoSfondo = c; } catch (_) {}
}

// Lascia vedere cosa la shell disegna sotto la vista, finché la pagina non ha disegnato (tabs/fotoAlRitorno.js).
function scopri(view, si) {
  if (si) scoperte.add(view); else scoperte.delete(view);
  applica(view);
}

// Ogni vista di una scheda passa di qui alla nascita: prende il colore e lo cambia a ogni pagina che si apre in lei.
function vesti(view) {
  if (!view || viste.has(view)) return view;
  viste.add(view);
  applica(view);
  try {
    const wc = view.webContents;
    wc.on('did-navigate', () => applica(view));
    wc.once('destroyed', () => viste.delete(view));
  } catch (_) {}
  return view;
}

function aggiornaTutto() {
  for (const v of [...viste]) applica(v);
  try {
    const { BrowserWindow } = require('electron');
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w._filoTabs || w.isDestroyed()) continue;
      try { w.setBackgroundColor(coloreDellaFinestra(w)); } catch (_) {}
    }
  } catch (_) {}
}

function segui(s) {
  impostazioni = s && typeof s === 'object' ? s : null;
  if (!temaDiSistemaSeguito) {
    const nt = nativeTheme();
    if (nt && typeof nt.on === 'function') { nt.on('updated', aggiornaTutto); temaDiSistemaSeguito = true; }
  }
  aggiornaTutto();
}

// Quello che pageBootstrap.js applica prima del primo disegno: la scelta del tema (non risolta: «system» la risolve la
// pagina con matchMedia), la dimensione del testo e i token validi.
function perLaPagina(s = impostazioni) {
  const T = globalThis.SN_THEME_TOKENS;
  const tokens = s && s.themeTokens && typeof s.themeTokens === 'object' ? s.themeTokens : {};
  return {
    theme: s && typeof s.theme === 'string' ? s.theme : 'system',
    textScale: s && s.textScale != null ? s.textScale : 1,
    themeTokens: T ? T.sanitize(tokens).clean : {},
  };
}

// SINCRONO: il preload delle pagine interne lo chiede prima degli script della pagina. `cancello` è l'ipcMain di ipc.js,
// che lo lascia passare solo da una pagina di Filo.
function ascolta(cancello) {
  cancello.on('filo:tema-pagina', (event) => {
    try { event.returnValue = perLaPagina(); } catch (_) { event.returnValue = null; }
  });
}

module.exports = {
  ascolta, segui, vesti, scopri, colore, coloreDellaVista, coloreDellaFinestra, temaRisolto, perLaPagina, SFONDO_SITI,
  SFONDO_FINESTRA_INCOGNITO,
};
