// Il clic sulla fila delle schede che finisce nella cornice (#3059): su Windows la mappa delle zone trascinabili può
// restare vecchia, e il sistema prende il clic per la presa della finestra. Qui si fa rigenerare la mappa e si rimanda il
// clic alla barra, che decide cosa fa. Lato barra: src/renderer/zone-cornice.js; prove: tests/unit/clicNellaCornice.test.mjs.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { nellaBarra, ripetiClic } = require('./puntoNellaBarra');

const HTCAPTION = 2;
const WM_NCMOUSEMOVE = 0x00A0;
const WM_NCLBUTTONDBLCLK = 0x00A3;
// Il clic parte dalla pressione: il rilascio del sinistro se lo tiene il ciclo di spostamento di Windows. Il tasto destro
// non sta qui: il suo menu di sistema si ferma solo da `system-context-menu`.
const CLIC = new Map([
  [0x00A1, { button: 'left', clickCount: 1 }],
  [WM_NCLBUTTONDBLCLK, { button: 'left', clickCount: 2 }],
  [0x00A7, { button: 'middle', clickCount: 1 }],
  [0x00A9, { button: 'middle', clickCount: 1 }],
]);
// show, restore e focus arrivano insieme a un ripristino: una rigenerazione basta.
const RAFFICA_MS = 150;
// Se la mappa non guarisce, il puntatore che passa sulla fila non la fa rifare di continuo.
const PASSAGGIO_MS = 1000;
// Una fila con più zone di così non c'è: il tetto serve solo contro un messaggio gonfiato.
const TETTO_ZONE = 200;
const NOME_FILE = 'diagnosi-cornice.json';

// lParam dei messaggi del mouse sulla cornice: x e y dello schermo in pixel fisici, con segno (un secondo schermo a
// sinistra è negativo).
function puntoDaLParam(lParam) {
  if (!Buffer.isBuffer(lParam) || lParam.length < 4) return null;
  return { x: lParam.readInt16LE(0), y: lParam.readInt16LE(2) };
}

function hitTestDaWParam(wParam) {
  if (!Buffer.isBuffer(wParam) || wParam.length < 4) return null;
  return wParam.readUInt32LE(0);
}

// La conversione del sistema conosce lo schermo di ogni punto; senza, il fattore di scala dello schermo della finestra.
function daFisico(fisico, win, screen = require('electron').screen) {
  if (!fisico) return null;
  if (typeof screen.screenToDipPoint === 'function') return screen.screenToDipPoint(fisico);
  const scala = (screen.getDisplayMatching(win.getBounds()) || {}).scaleFactor || 1;
  return { x: fisico.x / scala, y: fisico.y / scala };
}

function siClicca(punto, zone) {
  return !!punto && Array.isArray(zone)
    && zone.some((r) => punto.x >= r.x && punto.x < r.x + r.w && punto.y >= r.y && punto.y < r.y + r.h);
}

// Le zone arrivano dalla barra: passa solo la forma attesa.
function zoneValide(dati) {
  if (!Array.isArray(dati)) return [];
  const out = [];
  for (const r of dati.slice(0, TETTO_ZONE)) {
    if (!r || typeof r !== 'object') continue;
    const [x, y, w, h] = [r.x, r.y, r.w, r.h].map(Number);
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue;
    out.push({ x, y, w, h });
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

// Windows ingrandisce o rimpicciolisce al doppio clic sulla presa, dopo questo messaggio, che non si può fermare: per la
// sua durata la finestra non è ingrandibile, e il doppio clic sulla fila non la tocca.
function senzaDoppioClic(win) {
  if (!win.isMaximizable()) return;
  win.setMaximizable(false);
  setImmediate(() => { try { if (!win.isDestroyed()) win.setMaximizable(true); } catch (_) {} });
}

function collega(win) {
  const stato = { zone: [] };
  const rigenera = creaRaffica(() => chiediRigenerazione(win));
  let ultimoPassaggio = 0;

  // Subito, senza aspettare la raffica: il secondo clic di un doppio clic deve già trovare la mappa buona.
  const soccorri = (dip, clic) => {
    if (!win._filoIncognito) conta();
    chiediRigenerazione(win);
    // Fuori dalla WndProc: il sistema sta ancora gestendo il messaggio.
    setImmediate(() => { try { ripetiClic(win, dip, clic); } catch (_) {} });
  };

  // Un messaggio del mouse che il sistema ha assegnato alla cornice. Lo chiama l'aggancio di Windows; le prove lo
  // chiamano coi messaggi che manderebbe il sistema. Vero se il punto era di un comando della fila.
  stato.messaggio = (msg, wParam, lParam) => {
    if (hitTestDaWParam(wParam) !== HTCAPTION) return false;
    const dip = daFisico(puntoDaLParam(lParam), win);
    if (!siClicca(nellaBarra(dip, win), stato.zone)) return false;
    if (msg === WM_NCMOUSEMOVE) {
      // La mappa guarisce già al passaggio, prima del clic: la X di una scheda si vede solo col puntatore sopra.
      const ora = Date.now();
      if (ora - ultimoPassaggio >= PASSAGGIO_MS) { ultimoPassaggio = ora; chiediRigenerazione(win); }
      return true;
    }
    const clic = CLIC.get(msg);
    if (!clic) return false;
    if (msg === WM_NCLBUTTONDBLCLK) senzaDoppioClic(win);
    soccorri(dip, clic);
    return true;
  };
  win._filoCornice = stato;

  for (const ev of ['show', 'restore', 'focus']) win.on(ev, () => rigenera());

  // Il tasto destro che il sistema tiene per sé (Windows e Linux; su Mac arriva alla shell): su un comando della fila si
  // ripete lì, sulla presa vera si apre il menu della fila al posto di quello della finestra (#2097).
  win.on('system-context-menu', (event, punto) => {
    event.preventDefault();
    try {
      const dip = require('electron').screen.getCursorScreenPoint();
      if (siClicca(nellaBarra(dip, win), stato.zone)) { soccorri(dip, { button: 'right' }); return; }
      if (win.webContents.isDestroyed()) return;
      // Il punto arriva in pixel fisici: con lo schermo ingrandito non è nella misura della finestra.
      const p = nellaBarra(daFisico({ x: Number(punto && punto.x), y: Number(punto && punto.y) }, win), win);
      if (p) win.webContents.send('shell:menu-da-fuori', { cosa: 'fila', x: Math.round(p.x), y: Math.round(p.y) });
    } catch (_) {}
  });

  if (process.platform === 'win32') {
    for (const msg of [WM_NCMOUSEMOVE, ...CLIC.keys()]) {
      try {
        win.hookWindowMessage(msg, (wParam, lParam) => { try { stato.messaggio(msg, wParam, lParam); } catch (_) {} });
      } catch (_) {}
    }
  } else {
    // Mac e Linux: le zone trascinabili di una finestra senza bordo le decide Chromium al clic, non una mappa del sistema
    // che può restare vecchia; e hookWindowMessage esiste solo su Windows.
  }
  return stato;
}

function zone(win, dati) {
  const stato = win && win._filoCornice;
  if (stato) stato.zone = zoneValide(dati);
}

module.exports = {
  collega, zone,
  puntoDaLParam, hitTestDaWParam, daFisico, siClicca, zoneValide, creaRaffica,
  HTCAPTION, RAFFICA_MS, NOME_FILE,
};
