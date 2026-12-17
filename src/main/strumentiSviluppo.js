// Gli strumenti per sviluppatori sui siti (#981, D73): solo con l'impostazione accesa e solo su una scheda web, in una
// finestra nostra il cui preload filtra il protocollo (src/preload/strumenti-sviluppo.js). È l'unica porta che li apre:
// sentinella in tests/unit/strumentiSviluppo.test.mjs.

const { BrowserWindow } = require('electron');
const path = require('node:path');
require('../shared/tasti');

const PRELOAD = path.join(__dirname, '..', 'preload', 'strumenti-sviluppo.js');
const WEB = /^https?:\/\//i;
let acceso = false;
let seguito = false;
const aperti = new Map(); // webContents della scheda → finestra degli strumenti

const vivo = (x) => !!(x && !(typeof x.isDestroyed === 'function' && x.isDestroyed()));

// Una scheda o una finestrella di accesso col preload dei siti su un indirizzo http(s): mai la finestra principale, una
// pagina filo:// o un pannello.
function ammessa(wc) {
  if (!acceso || !vivo(wc) || wc._filoPaginaWeb !== true || wc._filoVistaInterna === true) return false;
  let url = '';
  try { url = String(wc.getURL() || ''); } catch (_) { return false; }
  return WEB.test(url);
}

function chiudi(wc) {
  const win = aperti.get(wc);
  aperti.delete(wc);
  try { if (vivo(wc)) wc.closeDevTools(); } catch (_) {}
  try { if (vivo(win)) win.destroy(); } catch (_) {}
}

function segui(wc) {
  if (wc._filoStrumentiSeguiti) return;
  wc._filoStrumentiSeguiti = true;
  // Una scheda che lascia il web chiude gli strumenti prima di caricare la pagina nuova.
  wc.on('did-start-navigation', (d) => {
    if (d && d.isMainFrame && !d.isSameDocument && !WEB.test(String(d.url || ''))) chiudi(wc);
  });
  wc.on('did-navigate', () => { if (aperti.has(wc) && !ammessa(wc)) chiudi(wc); });
  wc.on('devtools-closed', () => chiudi(wc));
  wc.once('destroyed', () => chiudi(wc));
}

// Apre (o porta davanti) gli strumenti della scheda; con un punto, ispeziona l'elemento lì. true = aperti.
function apri(wc, punto = null) {
  if (!ammessa(wc)) return false;
  let win = aperti.get(wc);
  // Con una finestra nostra isDevToolsOpened() resta false: lo stato lo tiene `aperti`.
  if (!vivo(win)) {
    if (win) chiudi(wc);
    win = new BrowserWindow({
      width: 1100, height: 760, show: false, autoHideMenuBar: true, title: 'Strumenti per sviluppatori',
      // Gli strumenti stessi non si ispezionano: dal loro preload passa il filtro.
      webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, nodeIntegration: false, devTools: false },
    });
    win._filoStrumentiDi = wc;
    aperti.set(wc, win);
    segui(wc);
    win.on('closed', () => { if (aperti.get(wc) === win) chiudi(wc); });
    wc.setDevToolsWebContents(win.webContents);
    wc.openDevTools({ mode: 'detach', activate: true });
    win.show();
  } else win.focus();
  if (punto && Number.isFinite(punto.x) && Number.isFinite(punto.y)) {
    try { wc.inspectElement(Math.round(punto.x), Math.round(punto.y)); } catch (_) {}
  }
  return true;
}

function alterna(wc) {
  if (vivo(aperti.get(wc))) { chiudi(wc); return true; }
  return apri(wc);
}

// Dal before-input-event: true se il tasto era degli strumenti e la pagina non deve vederlo.
function tasto(wc, input) {
  if (!input || input.type !== 'keyDown' || !globalThis.SN_TASTI.comandoStrumentiSviluppo(input)) return false;
  if (!ammessa(wc)) return false;
  if (!input.isAutoRepeat) alterna(wc);
  return true;
}

function configura(settings) {
  acceso = !!(settings && settings.strumentiSviluppo && settings.strumentiSviluppo.enabled === true);
  if (!acceso) for (const wc of [...aperti.keys()]) chiudi(wc);
}

// All'avvio e a ogni cambio delle impostazioni, come la barra dei menu.
function avvia() {
  if (seguito) return;
  seguito = true;
  try { globalThis.SN_STORAGE.getSettings().then(configura, () => {}); } catch (_) {}
  require('./shim/storage').onChanged((cambi) => { if (cambi && cambi.settings) configura(cambi.settings.newValue); });
}

module.exports = { avvia, configura, apri, tasto, chiudi, ammessa, aperti: (wc) => vivo(aperti.get(wc)) };
