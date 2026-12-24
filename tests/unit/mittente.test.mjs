// #1523, #589.7 — chi parla col main da una finestrella di accesso parla per la finestra di Filo da cui è nata: il segno
// incognito lo dà anche la sessione della partizione, le schede si aprono e si elencano nella finestra del suo tipo, mai
// in quella dell'altro. Electron è finto; i moduli sono quelli che l'app usa (mittente, winOf, chrome.tabs.query).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const userData = cartellaTemporanea('filo-mittente-');
process.env.FILO_USER_DATA = userData;

// fromPartition annuncia la sessione nuova come Electron: il punto di nascita ci mette il marchio dell'incognito.
const nascite = [];
const sessioni = new Map();
const sessioneDi = (p) => {
  if (!sessioni.has(p)) { sessioni.set(p, { partizione: p }); for (const fn of nascite) fn(sessioni.get(p)); }
  return sessioni.get(p);
};
const SESSIONE_NORMALE = { partizione: '' };
let finestre = [];
const electronFinto = {
  app: { getPath: () => userData, on(ev, fn) { if (ev === 'session-created') nascite.push(fn); }, isReady: () => true },
  safeStorage: { isEncryptionAvailable: () => false },
  session: { fromPartition: sessioneDi, defaultSession: SESSIONE_NORMALE },
  BrowserWindow: {
    getAllWindows: () => finestre,
    fromWebContents: (wc) => finestre.find((w) => w.webContents === wc) || null,
    getFocusedWindow: () => null,
  },
  screen: { getPrimaryDisplay: () => ({ scaleFactor: 1 }), getDisplayMatching: () => ({ scaleFactor: 1 }) },
};
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electronFinto;
  return caricaOriginale.call(this, request, parent, isMain);
};

require('../../src/shared/constants.js');
const Mittente = require('../../src/main/mittente.js');
const Sessioni = require('../../src/main/services/sessioni.js');
const { winOf } = require('../../src/main/services/handlersComuni.js');
const Disco = require('../../src/main/shim/storage.js');
require('../../src/main/shim/chrome-api.js');

let n = 0;
function webContents(ses, url = 'https://sito.example/') {
  return { id: ++n, session: ses, getURL: () => url, mainFrame: {} };
}
function scheda(id, url, ses) {
  return { id, url, title: url, view: { webContents: webContents(ses, url) } };
}
function finestraDiFilo({ incognito = false, schede = [] } = {}) {
  const partition = incognito ? `incognito-${++n}` : null;
  const w = {
    id: ++n,
    webContents: webContents(SESSIONE_NORMALE, 'filo://shell/'),
    isDestroyed: () => false,
    _filoTabs: { partition, incognito, activeId: schede[0] ? schede[0].id : null, tabs: [] },
  };
  if (incognito) w._filoIncognito = true;
  const ses = incognito ? Sessioni.diIncognito(() => sessioneDi(partition), partition) : SESSIONE_NORMALE;
  w._filoTabs.tabs = schede.map(([id, url]) => scheda(id, url, ses));
  return w;
}
// Una finestrella di accesso come la lascia _hardenAuthPopup: finestra sua, senza schede, sessione di chi l'apre.
function finestrella(origine, { segno = true, conOrigine = true } = {}) {
  const ses = origine._filoTabs.partition ? sessioneDi(origine._filoTabs.partition) : SESSIONE_NORMALE;
  const w = { id: ++n, webContents: webContents(ses, 'https://accounts.example/login'), isDestroyed: () => false };
  if (segno && origine._filoIncognito) w._filoIncognito = true;
  if (conOrigine) w._filoOrigine = origine;
  return w;
}
const dip = {
  finestre: () => finestre,
  finestraDi: (wc) => finestre.find((w) => w.webContents === wc) || null,
  finestraIncognitoDi: (s) => Sessioni.finestraIncognito(s),
  paginaDelloStrato: () => null,
  riserveDi: () => [],
};
const daFinestrella = (f) => Mittente.senderInfo({ sender: f.webContents, senderFrame: null }, dip);

test('la finestrella aperta da una scheda incognito parla come incognito e per la finestra incognito da cui è nata', () => {
  const normale = finestraDiFilo({ schede: [[1, 'https://a.example/']] });
  const inc = finestraDiFilo({ incognito: true, schede: [[2, 'https://segreto.example/']] });
  const f = finestrella(inc);
  finestre = [normale, inc, f];
  const info = daFinestrella(f);
  assert.equal(info.isIncognito, true);
  assert.equal(info.win, inc, 'la finestra del mittente è quella di Filo da cui nasce');
  assert.equal(info.finestrella, f);
  assert.equal(info.tab, null);
  // Gli scaricamenti chiesti da lì finiscono nell'ambito della partizione, quello che la finestra incognito elenca.
  assert.equal(require('../../src/main/services/downloads.js').scopeOfWindow(info.win), inc._filoTabs.partition);
});

test('senza il segno sulla finestra la sessione di una partizione incognito basta: senderInfo, ai-stream e menu di riserva', () => {
  const normale = finestraDiFilo({ schede: [[1, 'https://a.example/']] });
  const inc = finestraDiFilo({ incognito: true, schede: [[2, 'https://segreto.example/']] });
  const f = finestrella(inc, { segno: false, conOrigine: false });
  finestre = [normale, inc, f];
  const info = daFinestrella(f);
  assert.equal(info.isIncognito, true);
  assert.equal(Mittente.incognitoDi(f.webContents, f, dip), true);
  assert.equal(Mittente.ambitoIncognitoDi({ win: f, wc: f.webContents }, dip), inc._filoTabs.partition);
  // Una finestrella nata dalla normale resta normale.
  const g = finestrella(normale, { conOrigine: false });
  finestre.push(g);
  assert.equal(daFinestrella(g).isIncognito, false);
});

// #1805.2 — in Privacy massima la pagina dell'incognito sta nel jar del suo sito (#777), non nella sessione della finestra:
// il segno e l'ambito vengono dal marchio della nascita, per lei e per la finestrella aperta da lì.
test('il jar di un sito in incognito con Privacy massima è della sua finestra incognito, quello normale no', () => {
  const normale = finestraDiFilo({ schede: [[1, 'https://a.example/']] });
  const inc = finestraDiFilo({ incognito: true });
  const jar = Sessioni.diIncognito(() => sessioneDi(`${inc._filoTabs.partition}-priv-a.example`), inc._filoTabs.partition);
  const jarNormale = sessioneDi('filo-priv-a.example');
  finestre = [normale, inc];
  const pagina = webContents(jar);
  assert.equal(Mittente.ambitoIncognitoDi({ wc: pagina }, dip), inc._filoTabs.partition);
  assert.equal(Mittente.incognitoDi(pagina, null, dip), true);
  const f = { id: ++n, webContents: webContents(jar, 'https://accounts.example/login'), isDestroyed: () => false };
  finestre.push(f);
  assert.equal(daFinestrella(f).isIncognito, true, 'la finestrella aperta dal jar parla come normale');
  assert.equal(winOf(Mittente.senderInfo({ sender: f.webContents }, dip)), inc);
  assert.equal(Mittente.ambitoIncognitoDi({ wc: webContents(jarNormale) }, dip), '');
  assert.equal(Mittente.incognitoDi(webContents(jarNormale), null, dip), false);
});

// #3254 — il marchio della sessione può mancare: la scheda che nessuno vede ancora deve bastare a sé.
test('una scheda ancora in giudizio parla per la sua finestra, e in incognito come incognito', () => {
  const normale = finestraDiFilo({ schede: [[1, 'https://a.example/']] });
  const inc = finestraDiFilo({ incognito: true, schede: [[2, 'https://segreto.example/']] });
  const nascosta = scheda(3, 'https://aperta-da-lei.example/', SESSIONE_NORMALE);
  inc._filoTabs.inGiudizio = [nascosta];
  finestre = [normale, inc];
  const info = Mittente.senderInfo({ sender: nascosta.view.webContents, senderFrame: null }, dip);
  assert.equal(info.win, inc);
  assert.equal(info.tab?.id, 3);
  assert.equal(info.isIncognito, true);
});

test('ai-stream:start e il menu di riserva chiedono il segno a mittente.js, nessuno lo ricava da sé', () => {
  const fs = require('node:fs');
  const ipc = fs.readFileSync(require.resolve('../../src/main/ipc.js'), 'utf8');
  const flusso = ipc.slice(ipc.indexOf("'ai-stream:start'"), ipc.indexOf("'ai-stream:abort'"));
  assert.match(flusso, /const incognito = senderInfo\(event\)\.isIncognito;/);
  assert.doesNotMatch(flusso, /_filoIncognito/);
  const riserva = fs.readFileSync(require.resolve('../../src/main/menuDiRiserva.js'), 'utf8');
  assert.match(riserva, /require\('\.\/mittente'\)\.incognitoDi\(wc, win\)/);
  assert.doesNotMatch(riserva, /_filoIncognito/);
});

test('winOf dalla finestrella, con la normale per prima, restituisce la finestra incognito d\'origine', () => {
  const normale = finestraDiFilo({ schede: [[1, 'https://a.example/']] });
  const inc = finestraDiFilo({ incognito: true, schede: [[2, 'https://segreto.example/']] });
  const f = finestrella(inc);
  finestre = [normale, inc, f];
  assert.equal(winOf(Mittente.senderInfo({ sender: f.webContents }, dip)), inc);
  // Anche se la finestra non ricordasse da dove nasce: la sessione porta alla finestra incognito di quella partizione.
  const g = finestrella(inc, { conOrigine: false });
  finestre.push(g);
  assert.equal(winOf(Mittente.senderInfo({ sender: g.webContents }, dip)), inc);
});

test('winOf non ripiega mai su una finestra di tipo diverso dal mittente', () => {
  const inc = finestraDiFilo({ incognito: true, schede: [[2, 'https://segreto.example/']] });
  const normale = finestraDiFilo({ schede: [[1, 'https://a.example/']] });
  finestre = [inc, normale];
  // Un mittente normale senza finestra (strato, chiamata a mano) va nella normale anche se l'incognito sta in testa.
  assert.equal(winOf({ wc: webContents(SESSIONE_NORMALE) }), normale);
  // La finestrella di un incognito chiuso non trova la sua finestra: niente, non la normale.
  const chiusa = finestraDiFilo({ incognito: true });
  const f = finestrella(chiusa, { conOrigine: false });
  finestre = [normale, f];
  assert.equal(winOf(Mittente.senderInfo({ sender: f.webContents }, dip)), null);
  // Senza mittente resta la prima finestra con le schede, per le chiamate interne.
  finestre = [inc, normale];
  assert.equal(winOf(null), inc);
});

test('la barra dei menu con davanti la finestrella agisce sulla finestra da cui è nata, mai su un\'altra', () => {
  const inc = finestraDiFilo({ incognito: true });
  const f = finestrella(inc);
  assert.equal(Mittente.origineDellaFinestrella(f), inc);
  assert.equal(Mittente.origineDellaFinestrella(inc), null, 'una finestra con le schede non ha un\'origine');
  const chiusa = finestraDiFilo({ incognito: true });
  chiusa.isDestroyed = () => true;
  assert.equal(Mittente.origineDellaFinestrella(finestrella(chiusa)), null);
  const menu = require('node:fs').readFileSync(require.resolve('../../src/main/menu.js'), 'utf8');
  const corpo = menu.slice(menu.indexOf('function finestra()'), menu.indexOf('function finestrellaDavanti()'));
  // La regola sta nelle scorciatoie (#2934.1): la barra la chiede a loro, senza un suo ripiego su un'altra finestra.
  assert.match(corpo, /require\('\.\/shortcuts'\)\.finestraDiFilo\(\)/);
  assert.doesNotMatch(corpo, /getAllWindows/);
});

test('chrome.tabs.query: chi chiede vede le schede della sua finestra, senza finestra solo quelle del suo tipo', async () => {
  const inc = finestraDiFilo({ incognito: true, schede: [[2, 'https://segreto.example/']] });
  const normale = finestraDiFilo({ schede: [[1, 'https://a.example/']] });
  finestre = [inc, normale];
  const url = (l) => l.map((t) => t.url);
  assert.deepEqual(url(await chrome.tabs.query({ windowId: normale.id })), ['https://a.example/']);
  assert.deepEqual(url(await chrome.tabs.query({ windowId: inc.id })), ['https://segreto.example/']);
  // L'incognito in testa alla lista non entra nello stato di una richiesta normale, e viceversa.
  assert.deepEqual(url(await chrome.tabs.query({})), ['https://a.example/']);
  assert.deepEqual(url(await chrome.tabs.query({ windowId: 999 })), ['https://a.example/']);
  assert.deepEqual(url(await Disco.runIncognito(() => chrome.tabs.query({}))), ['https://segreto.example/']);
  require('../../src/shared/filoState.js');
  const elencate = await globalThis.SN_FILO_STATE.listTabs({ windowId: null });
  assert.deepEqual(url(elencate), ['https://a.example/']);
});

// #2259 — la chat della home accanto alla pagina non è una scheda: parla per la sua finestra, anche con un'altra finestra
// prima nella lista, e come pagina di Filo segnata.
test('la chat accanto alla pagina parla per la finestra dove sta, non per la prima', () => {
  const prima = finestraDiFilo({ schede: [[1, 'https://a.example/']] });
  const sua = finestraDiFilo({ schede: [[2, 'https://b.example/']] });
  const wc = webContents(SESSIONE_NORMALE, 'filo://newtab/?accanto=1');
  wc._filoVistaInterna = true;
  sua._filoTabs.chatAccanto = { possiede: (x) => x === wc };
  finestre = [prima, sua];
  const info = Mittente.senderInfo({ sender: wc, senderFrame: null }, dip);
  assert.equal(info.win, sua);
  assert.equal(info.accanto, true);
  assert.equal(info.tab, null);
  assert.equal(info.interna, true);
  assert.equal(winOf(info), sua);
  // Una scheda qualunque non diventa «accanto».
  assert.equal(Mittente.senderInfo({ sender: prima._filoTabs.tabs[0].view.webContents, senderFrame: null }, dip).accanto, undefined);
});
