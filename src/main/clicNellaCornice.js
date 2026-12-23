// Il clic sulla fila delle schede che finisce nella cornice (#3059): su Windows la mappa delle zone trascinabili può
// restare vecchia dopo l'avvio, e il sistema prende il clic per un trascinamento. Qui si fa rigenerare la mappa e, su
// Windows, si soccorre il clic. Lato barra: src/renderer/zone-cornice.js; prove: tests/unit/clicNellaCornice.test.mjs.

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const WM_NCLBUTTONDOWN = 0x00A1;
const HTCAPTION = 2;
// show, restore e focus arrivano insieme a un ripristino, e un clic perso si ripete in fretta: una rigenerazione basta.
const RAFFICA_MS = 150;
// Una fila con più schede di così non c'è: il tetto serve solo contro un messaggio gonfiato.
const TETTO_RETTANGOLI = 2000;
const NOME_FILE = 'diagnosi-cornice.json';

// lParam di WM_NCLBUTTONDOWN: x e y dello schermo in pixel fisici, con segno (un secondo schermo a sinistra è negativo).
function puntoDaLParam(lParam) {
  if (!Buffer.isBuffer(lParam) || lParam.length < 4) return null;
  return { x: lParam.readInt16LE(0), y: lParam.readInt16LE(2) };
}

function hitTestDaWParam(wParam) {
  if (!Buffer.isBuffer(wParam) || wParam.length < 4) return null;
  return wParam.readUInt32LE(0);
}

// Dal punto fisico dello schermo alle coordinate CSS della barra: `aDip` è la conversione del sistema, che conosce lo
// schermo di ogni punto; senza, il fattore di scala dello schermo della finestra.
function nellaBarra(fisico, { contenuto, scala = 1, zoom = 1, aDip = null } = {}) {
  if (!fisico || !contenuto) return null;
  const dip = typeof aDip === 'function' ? aDip(fisico) : { x: fisico.x / (scala || 1), y: fisico.y / (scala || 1) };
  if (!dip || !Number.isFinite(dip.x) || !Number.isFinite(dip.y)) return null;
  const z = zoom || 1;
  return { x: (dip.x - contenuto.x) / z, y: (dip.y - contenuto.y) / z };
}

// Un punto che il sistema dà in pixel fisici dello schermo, nella barra di quella finestra: il clic soccorso e il tasto
// destro sulla zona di trascinamento passano tutti e due da qui (#2097).
function daSchermoABarra(win, fisico) {
  const { screen } = require('electron');
  const aDip = typeof screen.screenToDipPoint === 'function' ? (p) => screen.screenToDipPoint(p) : null;
  const scala = aDip ? 1 : (screen.getDisplayMatching(win.getBounds()) || {}).scaleFactor || 1;
  return nellaBarra(fisico, { contenuto: win.getContentBounds(), scala, zoom: win.webContents.getZoomFactor() || 1, aDip });
}

function schedaColpita(punto, rettangoli) {
  if (!punto || !Array.isArray(rettangoli)) return null;
  for (const r of rettangoli) {
    if (punto.x >= r.x && punto.x < r.x + r.w && punto.y >= r.y && punto.y < r.y + r.h) return r.id;
  }
  return null;
}

// I rettangoli arrivano dalla barra: passa solo la forma attesa.
function rettangoliValidi(dati) {
  if (!Array.isArray(dati)) return [];
  const out = [];
  for (const r of dati.slice(0, TETTO_RETTANGOLI)) {
    if (!r || typeof r !== 'object') continue;
    const id = typeof r.id === 'string' || typeof r.id === 'number' ? String(r.id).slice(0, 64) : '';
    const [x, y, w, h] = [r.x, r.y, r.w, r.h].map(Number);
    if (!id || ![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue;
    out.push({ id, x, y, w, h });
  }
  return out;
}

// Una richiesta per raffica: le altre che arrivano mentre la prima aspetta non ne aggiungono.
function creaRaffica(invia, { attesa = RAFFICA_MS, timer = setTimeout } = {}) {
  let inAttesa = false;
  return function chiedi() {
    if (inAttesa) return false;
    inAttesa = true;
    timer(() => { inAttesa = false; try { invia(); } catch (_) {} }, attesa);
    return true;
  };
}

// Il conto resta sulla macchina: dice all'owner se il clic perso succede ancora. In incognito non si scrive niente.
let contoInMemoria = null;
function fileDelConto() {
  const dir = require('./variabiliDiProva').variabileDiProva('FILO_USER_DATA') ||require('electron').app.getPath('userData');
  return path.join(dir, NOME_FILE);
}
function leggiConto() {
  try {
    const d = JSON.parse(fs.readFileSync(fileDelConto(), 'utf8'));
    return { clicSoccorsi: Number.isFinite(d.clicSoccorsi) ? d.clicSoccorsi : 0, ultimo: typeof d.ultimo === 'string' ? d.ultimo : null };
  } catch (_) { return { clicSoccorsi: 0, ultimo: null }; }
}
function conta() {
  if (!contoInMemoria) contoInMemoria = leggiConto();
  contoInMemoria.clicSoccorsi += 1;
  contoInMemoria.ultimo = new Date().toISOString();
  try { fs.writeFileSync(fileDelConto(), JSON.stringify(contoInMemoria)); } catch (_) {}
}

function chiediRigenerazione(win) {
  try {
    if (win.isDestroyed() || win.webContents.isDestroyed()) return;
    win.webContents.send('shell:rigenera-zone');
  } catch (_) {}
}

function collega(win, tabs) {
  const stato = { rettangoli: [] };
  const rigenera = creaRaffica(() => chiediRigenerazione(win));
  stato.rigenera = rigenera;
  // Il soccorso di un clic che il sistema ha assegnato alla cornice: la scheda sotto il punto si attiva, e la mappa si
  // rigenera. Lo chiama l'aggancio di Windows; le prove lo chiamano coi messaggi che manderebbe il sistema.
  stato.clicNellaCornice = (wParam, lParam) => {
    if (hitTestDaWParam(wParam) !== HTCAPTION) return null;
    const { screen } = require('electron');
    const contenuto = win.getContentBounds();
    const fisico = puntoDaLParam(lParam);
    const aDip = typeof screen.screenToDipPoint === 'function' ? (p) => screen.screenToDipPoint(p) : null;
    const scala = aDip ? 1 : (screen.getDisplayMatching(win.getBounds()) || {}).scaleFactor || 1;
    const punto = nellaBarra(fisico, { contenuto, scala, zoom: win.webContents.getZoomFactor() || 1, aDip });
    const id = schedaColpita(punto, stato.rettangoli);
    if (id == null) return null;
    const scheda = tabs.tabs.find((t) => String(t.id) === id);
    if (!scheda) return null;
    if (!win._filoIncognito) conta();
    rigenera();
    // Fuori dalla WndProc: il sistema sta ancora gestendo il messaggio.
    setImmediate(() => { try { if (!win.isDestroyed()) tabs.activate(scheda.id); } catch (_) {} });
    return scheda.id;
  };
  win._filoCornice = stato;

  for (const ev of ['show', 'restore', 'focus']) win.on(ev, () => rigenera());

  if (process.platform === 'win32') {
    try {
      win.hookWindowMessage(WM_NCLBUTTONDOWN, (wParam, lParam) => { try { stato.clicNellaCornice(wParam, lParam); } catch (_) {} });
    } catch (_) {}
  } else {
    // Mac e Linux: le zone trascinabili di una finestra senza bordo le decide Chromium al clic, non una mappa del sistema
    // che può restare vecchia; e hookWindowMessage esiste solo su Windows.
  }
  return stato;
}

function rettangoli(win, dati) {
  const stato = win && win._filoCornice;
  if (stato) stato.rettangoli = rettangoliValidi(dati);
}

module.exports = {
  collega, rettangoli,
  puntoDaLParam, hitTestDaWParam, nellaBarra, schedaColpita, rettangoliValidi, creaRaffica,
  WM_NCLBUTTONDOWN, HTCAPTION, RAFFICA_MS, NOME_FILE,
};
