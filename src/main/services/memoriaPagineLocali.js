// localStorage e sessionStorage delle pagine del computer (#1905.5). Col fusibile dei privilegi file:// spento Electron li
// nega: Filo li tiene al suo posto, uno per cartella, accanto agli altri dati della sessione di quella cartella
// (fileDelComputer.js). La metà nella pagina è src/preload/memoria-locale.js. Prova: tests/file-del-computer-memoria.spec.mjs.

'use strict';

const path = require('node:path');
const Disco = require('./scritturaAtomica');

const FILE = 'memoria-delle-pagine.json';
const RIPOSO_MS = 300;
// Il tetto vero, quello di Chromium, lo dice la pagina con l'errore di sempre (memoria-locale.js). Questo, più largo,
// ferma solo chi lo salta.
const TETTO = 12 * 1024 * 1024;
const locali = new Map();       // sessione → area
const diScheda = new WeakMap(); // webContents → area, il sessionStorage della scheda

const nuovaArea = (file = null) => ({ voci: new Map(), peso: 0, file, timer: null, sporca: false, giro: 0 });
const mio = (wc) => require('./fileDelComputer').inSessioneDiFile(wc);

function areaLocale(ses) {
  let a = locali.get(ses);
  if (a) return a;
  // In incognito la sessione non sta sul disco, e la memoria nemmeno.
  const dir = typeof ses.isPersistent === 'function' && ses.isPersistent() ? ses.storagePath : null;
  a = nuovaArea(dir ? path.join(dir, FILE) : null);
  locali.set(ses, a);
  if (!a.file) return a;
  let buf = null;
  try { buf = Disco.leggiSync(a.file); } catch (e) {
    console.warn('[Filo] memoria delle pagine del computer non letta:', e?.message || e);
    a.file = null; // c'è ma non si legge: non si sovrascrive
  }
  if (!buf) return a;
  try {
    for (const [k, v] of JSON.parse(buf.toString('utf8'))) metti(a, String(k), String(v));
  } catch (e) {
    console.warn('[Filo] memoria delle pagine del computer rovinata, messa da parte:', e?.message || e);
    a.voci.clear();
    a.peso = 0;
    try { Disco.mettiDaParteSync(a.file); } catch (_) { a.file = null; }
  }
  return a;
}

function areaDi(wc, quale) {
  if (quale === 'locale') return areaLocale(wc.session);
  if (!diScheda.has(wc)) diScheda.set(wc, nuovaArea());
  return diScheda.get(wc);
}

function metti(a, k, v) {
  const prima = a.voci.get(k);
  const peso = a.peso + v.length + (prima === undefined ? k.length : -prima.length);
  if (peso > TETTO) return false;
  a.voci.set(k, v);
  a.peso = peso;
  return true;
}

const contenuto = (a) => JSON.stringify([...a.voci]);
function programma(a) {
  if (!a.file) return;
  a.sporca = true;
  if (a.timer) return;
  a.timer = setTimeout(() => {
    a.timer = null;
    if (!a.sporca) return;
    a.sporca = false;
    const giro = ++a.giro;
    Disco.scrivi(a.file, contenuto(a), { primaDiRinominare: () => giro === a.giro }).catch((e) => {
      console.warn('[Filo] memoria delle pagine del computer non scritta:', e?.message || e);
      if (giro === a.giro) a.sporca = true; // ci riprova la scrittura dopo, o la chiusura
    });
  }, RIPOSO_MS);
}

function scriviSubito() {
  for (const a of locali.values()) {
    clearTimeout(a.timer);
    a.timer = null;
    if (!a.file || !a.sporca) continue;
    a.sporca = false;
    a.giro++;
    try { Disco.scriviSync(a.file, contenuto(a)); } catch (e) { a.sporca = true; console.warn('[Filo] memoria delle pagine del computer non scritta:', e?.message || e); }
  }
}

// Quello che la pagina ha cambiato: `k` null svuota, `v` null toglie. Le altre pagine della cartella lo sanno, come in
// un browser: se no una scheda aperta da prima rimetterebbe quello vecchio.
function cambia(event, quale, k, v) {
  const wc = event.sender;
  if (!mio(wc) || (quale !== 'locale' && quale !== 'scheda')) return;
  if ((k !== null && typeof k !== 'string') || (v !== null && typeof v !== 'string')) return;
  const a = areaDi(wc, quale);
  if (k === null) { a.voci.clear(); a.peso = 0; }
  else if (v === null) {
    const prima = a.voci.get(k);
    if (prima === undefined) return;
    a.voci.delete(k);
    a.peso -= k.length + prima.length;
  } else if (!metti(a, k, v)) { console.warn('[Filo] memoria delle pagine del computer: oltre il tetto, voce rifiutata'); return; }
  programma(a);
  const da = event.senderFrame;
  const url = String((da && da.url) || '');
  const pagine = quale === 'locale' ? require('electron').webContents.getAllWebContents().filter((x) => !x.isDestroyed() && x.session === wc.session) : [wc];
  for (const p of pagine) {
    for (const f of p.mainFrame.framesInSubtree) {
      if (da && f.processId === da.processId && f.routingId === da.routingId) continue;
      try { f.send('filo:memoria-locale-cambiata', quale, k, v, url); } catch (_) {}
    }
  }
}

function installa(ipcMain) {
  ipcMain.on('filo:memoria-locale', (event) => {
    let r = null;
    try {
      if (mio(event.sender)) r = { locale: [...areaDi(event.sender, 'locale').voci], scheda: [...areaDi(event.sender, 'scheda').voci] };
    } catch (e) { console.warn('[Filo] memoria delle pagine del computer:', e?.message || e); }
    event.returnValue = r;
  });
  ipcMain.on('filo:memoria-locale-cambia', (event, quale, k, v) => {
    try { cambia(event, quale, k, v); } catch (e) { console.warn('[Filo] memoria delle pagine del computer:', e?.message || e); }
  });
  // Dopo la chiusura delle finestre: l'ultima cosa scritta da una pagina è già arrivata.
  for (const ev of ['before-quit', 'will-quit']) require('electron').app.on(ev, scriviSubito);
}

// La sessione si svuota (una finestra incognito chiusa): va via anche questa.
function dimentica(ses) { locali.delete(ses); }

module.exports = { installa, dimentica };
