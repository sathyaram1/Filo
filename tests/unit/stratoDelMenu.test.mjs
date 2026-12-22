// Sentinella (#1053, #1056): lo strato è l'unico posto del menu del tasto destro; quello che non risponde è guasto e si
// ricrea, con l'errore nel registro e l'avviso; il punto che riceve sta sempre dentro la scheda.
// Regole: patterns/il-menu-del-tasto-destro-sta-in-uno-strato-sopra-la-scheda.md

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Strato = require('../../src/main/stratoDelMenu.js');

// Le impostazioni che _apri chiede al main: qui non serve il main vero.
require.cache[require.resolve('../../src/main/services/handlers.js')] = {
  id: 'handlers', filename: 'handlers', loaded: true, exports: { getEffectiveSettings: async () => ({}) },
};
// Gli avvisi alla cornice, contati.
const avvisi = [];
require.cache[require.resolve('../../src/main/services/avvisoFinestra.js')] = {
  id: 'avvisoFinestra', filename: 'avvisoFinestra', loaded: true,
  exports: { allaCornice: (wc, dati) => { avvisi.push({ wc, dati }); return true; } },
};

test('l\'interruttore del menu nella pagina non c\'è più: né l\'impostazione né la voce della chat', () => {
  require('../../src/shared/constants.js');
  require('../../src/shared/preferences.js');
  assert.equal(Strato.acceso, undefined);
  assert.equal(Strato.segui, undefined);
  assert.deepEqual(globalThis.SN_CONST.DEFAULT_SETTINGS.menuNelloStrato, { righeSelezione: 2 });
  for (const chiave of ['menu sopra la pagina', 'menu_nello_strato']) {
    const r = globalThis.SN_PREF.buildPreferencePartial(chiave, 'no');
    assert.equal(r ? (r.partial || {}).menuNelloStrato : undefined, undefined, chiave);
  }
});

// Uno strato con una finestra finta: la vista e il disegno li fa il test.
function stratoConFinestra() {
  const cornice = { id: 'cornice' };
  const win = { isDestroyed: () => false, webContents: cornice };
  const s = new Strato.StratoDelMenu(win);
  const frame = { frameTreeNodeId: 7, detached: false, send: () => {} };
  const wc = { id: 1, isDestroyed: () => false };
  let nate = 0;
  s._vista = () => { nate += 1; return null; };
  s._pronta = async () => true;
  s.mostra = () => { s.aperto = { wc, seq: 5, area: {} }; return true; };
  const apri = (id) => {
    s.clic = { wc, punto: { x: 1, y: 1 }, nodo: 7, alle: Date.now() };
    return s.apriDa({ wc, frame }, { id, menu: { items: [] } });
  };
  return { s, cornice, apri, nate: () => nate };
}

async function conErrori(fn) {
  const errori = [];
  const prima = console.error;
  console.error = (...a) => { const t = a.join(' '); if (t.includes('strato del menu')) errori.push(t); };
  mock.timers.enable({ apis: ['setTimeout'] });
  avvisi.length = 0;
  globalThis.SN_I18N = { t: (k) => (k === 'menu_strato_guasto' ? 'Il menu del tasto destro non si è aperto.' : k) };
  try { await fn(errori); } finally { mock.timers.reset(); console.error = prima; }
}
const unGiro = () => new Promise((ok) => setImmediate(ok));

test('#1056: lo strato che non disegna entro il tetto è guasto: il no, la vista rinasce, l\'errore nel registro e l\'avviso', () => conErrori(async (errori) => {
  const { s, cornice, apri, nate } = stratoConFinestra();
  const p = apri('a');
  await unGiro();
  assert.ok(s.menu && s.menu.pronto, 'mostrato, aspetta il disegno');
  mock.timers.tick(Strato.DISEGNO_MS - 1);
  assert.deepEqual(errori, [], 'prima del tetto non è guasto');
  mock.timers.tick(1);
  assert.deepEqual(await p, { ok: false });
  assert.equal(s.menu, null);
  assert.equal(s.aperto, null);
  assert.match(errori.join('\n'), /strato del menu: non ha disegnato il menu entro 3000 ms/);
  assert.equal(avvisi.length, 1);
  assert.equal(avvisi[0].wc, cornice);
  assert.equal(avvisi[0].dati.text, 'Il menu del tasto destro non si è aperto.');
  await unGiro();
  assert.equal(nate(), 1, 'la vista rinasce');
}));

test('#1056: lo strato che non finisce di caricare è guasto subito, senza mostrare niente', () => conErrori(async (errori) => {
  const { s, apri } = stratoConFinestra();
  let mostrati = 0;
  s.mostra = () => { mostrati += 1; return true; };
  s._pronta = async () => false;
  assert.deepEqual(await apri('a'), { ok: false });
  assert.equal(mostrati, 0);
  assert.match(errori.join('\n'), /non ha finito di caricare/);
  assert.equal(avvisi.length, 1);
}));

test('#1056: disegnato in tempo, o chiuso dall\'utente prima, non è un guasto', () => conErrori(async (errori) => {
  const { s, apri } = stratoConFinestra();
  const p = apri('a');
  await unGiro();
  s.disegnato({ seq: 5 });
  assert.deepEqual(await p, { ok: true, mostrato: true });
  mock.timers.tick(Strato.DISEGNO_MS);
  const q = apri('b');
  await unGiro();
  s.nascondi();
  assert.deepEqual(await q, { ok: false, chiuso: true });
  mock.timers.tick(Strato.DISEGNO_MS);
  assert.equal(errori.length, 0);
  assert.equal(avvisi.length, 0);
}));

test('la risposta ad APRI: mostrato solo quando lo strato ha disegnato, chiuso se l\'utente l\'ha chiuso prima', async () => {
  const s = new Strato.StratoDelMenu(null);
  const frame = { frameTreeNodeId: 7, detached: false, send: () => {} };
  const wc = { id: 1, isDestroyed: () => false };
  // Il tasto destro visto, poi un menu che lo strato non riesce a mostrare (nessuna area): no, senza «chiuso».
  s.clic = { wc, punto: { x: 1, y: 1 }, nodo: 7, alle: Date.now() };
  s._pronta = async () => true;
  const r = await s.apriDa({ wc, frame }, { id: 'a', menu: { items: [] } });
  assert.deepEqual(r, { ok: false });
  // Mostrato: la risposta aspetta `strato:disegnato`; chiuso prima, dice «chiuso».
  s.clic = { wc, punto: { x: 1, y: 1 }, nodo: 7, alle: Date.now() };
  s.mostra = () => { s.aperto = { wc, seq: 5, area: {} }; return true; };
  const p = s.apriDa({ wc, frame }, { id: 'b', menu: { items: [] } });
  await new Promise((ok) => setImmediate(ok));
  s.nascondi();
  assert.deepEqual(await p, { ok: false, chiuso: true });
  // Disegnato dallo strato: mostrato. Un `disegnato` di un altro menu (seq vecchio) non conta.
  s.clic = { wc, punto: { x: 1, y: 1 }, nodo: 7, alle: Date.now() };
  const q = s.apriDa({ wc, frame }, { id: 'c', menu: { items: [] } });
  let esito = null;
  q.then((v) => { esito = v; });
  await new Promise((ok) => setImmediate(ok));
  s.disegnato({ seq: 4 });
  await new Promise((ok) => setImmediate(ok));
  assert.equal(esito, null);
  s.disegnato({ seq: 5 });
  assert.deepEqual(await q, { ok: true, mostrato: true });
  s.nascondi();
});

test('un\'altra scheda davanti mentre lo strato carica: il menu in arrivo risponde «chiuso»', async () => {
  const s = new Strato.StratoDelMenu(null);
  const frame = { frameTreeNodeId: 7, detached: false, send: () => {} };
  const wc = { id: 1, isDestroyed: () => false };
  const altra = { id: 2, isDestroyed: () => false };
  let davanti = wc;
  s.schedaAttiva = () => davanti;
  let pronta;
  s._pronta = () => new Promise((ok) => { pronta = ok; });
  s.clic = { wc, punto: { x: 1, y: 1 }, nodo: 7, alle: Date.now() };
  const p = s.apriDa({ wc, frame }, { id: 'a', menu: { items: [] } });
  await new Promise((ok) => setImmediate(ok));
  // La stessa scheda davanti (area cambiata): il menu in arrivo resta.
  s.posa();
  assert.ok(s.menu && s.menu.id === 'a');
  davanti = altra;
  s.posa();
  assert.equal(s.menu, null);
  pronta(true);
  assert.deepEqual(await p, { ok: false, chiuso: true });
});

test('una pagina di Filo apre lo strato anche senza tasto destro, al suo punto per lo zoom; un sito o un riquadro no', async () => {
  const s = new Strato.StratoDelMenu(null);
  s._pronta = async () => true;
  const mostrati = [];
  s.mostra = (wc, punto) => { mostrati.push(punto); return false; };
  const principale = { frameTreeNodeId: 7, detached: false, send: () => {}, url: 'filo://preferences/preferences.html' };
  const wc = { id: 1, isDestroyed: () => false, mainFrame: principale, getZoomFactor: () => 1.25 };
  const menu = { items: [], origine: { x: 100, y: 40, zoom: 1.25 } };
  assert.deepEqual(await s.apriDa({ wc, frame: principale }, { id: 'a', menu }), { ok: false });
  assert.deepEqual(mostrati, [{ x: 125, y: 50 }], 'aperto subito, nei px della scheda');
  // Un sito nello stesso posto, o un riquadro della pagina di Filo: aspettano il tasto destro, che non arriva.
  const sito = { ...principale, url: 'https://esempio.it/' };
  const conSito = { ...wc, mainFrame: sito };
  const riquadro = { frameTreeNodeId: 9, detached: false, send: () => {}, url: 'filo://preferences/x.html' };
  const strato = { ...principale, url: 'filo://menu/' };
  for (const [w, f, id] of [[conSito, sito, 'b'], [wc, riquadro, 'c'], [{ ...wc, mainFrame: strato }, strato, 'd']]) {
    s.apriDa({ wc: w, frame: f }, { id, menu });
    await new Promise((ok) => setImmediate(ok));
    assert.equal(s.inArrivo && s.inArrivo.id, id, `${id} aspetta il tasto destro`);
    assert.equal(mostrati.length, 1, `${id}: niente strato senza tasto destro`);
  }
  s.inArrivo = null;
});

// #1054.3: Chromium sul Mac consegna Ctrl+clic come clic sinistro con Ctrl, ed è il tasto destro del Mac.
test('il clic fuori che apre il menu nuovo: tasto destro ovunque, Ctrl+clic solo sul Mac, mai Cmd+clic', () => {
  const R = Strato.riapreIlMenu;
  const destro = { button: 2, ctrl: false, meta: false };
  const ctrlClic = { button: 0, ctrl: true, meta: false };
  for (const p of ['darwin', 'win32', 'linux']) {
    assert.equal(R(destro, p), true, `tasto destro su ${p}`);
    assert.equal(R({ button: 0, ctrl: false, meta: false }, p), false, `clic semplice su ${p}`);
    assert.equal(R({ button: 0, ctrl: false, meta: true }, p), false, `Cmd+clic su ${p}`);
    assert.equal(R({ button: 1, ctrl: true, meta: false }, p), false, `Ctrl+clic centrale su ${p}`);
  }
  assert.equal(R(ctrlClic, 'darwin'), true, 'Ctrl+clic sul Mac');
  assert.equal(R({ button: 0, ctrl: true, meta: true }, 'darwin'), false, 'Ctrl+Cmd+clic sul Mac resta un clic');
  assert.equal(R(ctrlClic, 'win32'), false, 'Ctrl+clic su Windows non è un tasto destro');
  assert.equal(R(ctrlClic, 'linux'), false, 'Ctrl+clic su Linux non è un tasto destro');
  assert.equal(R(null, 'darwin'), false);
});

function stratoAperto(wc) {
  const s = new Strato.StratoDelMenu(null);
  const area = { x: 0, y: 80, width: 800, height: 600 };
  s.aperto = { wc, punto: { x: 10, y: 10 }, area, seq: 3 };
  s.schedaAttiva = () => wc;
  s.area = () => area;
  const ordine = [];
  s.nascondi = () => { ordine.push('chiuso'); s.aperto = null; };
  return { s, ordine };
}

test('#1054.2: la rotella fuori dal menu normale arriva alla scheda prima che il menu si chiuda, una volta', () => {
  const eventi = [];
  const wc = { id: 1, isDestroyed: () => false, sendInputEvent: (e) => eventi.push(e) };
  const { s, ordine } = stratoAperto(wc);
  wc.sendInputEvent = (e) => { eventi.push(e); ordine.push(e.type); };
  s.gestoAlle = Date.now();
  s._fuori({ seq: 3, rotella: { x: 300, y: 200, dx: 0, dy: 120 } });
  assert.deepEqual(ordine, ['mouseWheel', 'chiuso']);
  assert.deepEqual(eventi, [{ type: 'mouseWheel', x: 300, y: 200, deltaX: -0, deltaY: -120, canScroll: true }]);
  // Il menu è già chiuso: un secondo messaggio dello stesso menu non rigioca niente.
  s._fuori({ seq: 3, rotella: { x: 300, y: 200, dx: 0, dy: 120 } });
  assert.equal(eventi.length, 1);
});

test('#1054.2: senza un gesto vero sullo strato, o per un menu vecchio, la rotella non arriva alla scheda', () => {
  const eventi = [];
  const wc = { id: 1, isDestroyed: () => false, sendInputEvent: (e) => eventi.push(e) };
  const { s } = stratoAperto(wc);
  s.gestoAlle = 0;
  s._fuori({ seq: 3, rotella: { x: 1, y: 1, dx: 0, dy: 50 } });
  assert.equal(eventi.length, 0, 'nessun gesto visto dal main');
  const altro = stratoAperto(wc).s;
  altro.gestoAlle = Date.now();
  altro._fuori({ seq: 2, rotella: { x: 1, y: 1, dx: 0, dy: 50 } });
  assert.equal(eventi.length, 0, 'il menu di prima');
  assert.ok(altro.aperto, 'e non chiude quello aperto');
});

test('#1054.3: un clic fuori che apre il menu nuovo lo rigioca come tasto destro, dopo la chiusura', () => {
  const eventi = [];
  const wc = { id: 1, isDestroyed: () => false, sendInputEvent: (e) => eventi.push(e) };
  const { s, ordine } = stratoAperto(wc);
  wc.sendInputEvent = (e) => { eventi.push(e); ordine.push(e.type); };
  s.clicAlle = Date.now();
  s._fuori({ seq: 3, clic: { x: 40, y: 50, button: 2, ctrl: false, meta: false } });
  assert.deepEqual(ordine, ['chiuso', 'mouseDown', 'mouseUp']);
  assert.ok(eventi.every((e) => e.button === 'right' && e.x === 40 && e.y === 50));
  const sinistro = stratoAperto(wc).s;
  sinistro.clicAlle = Date.now();
  sinistro._fuori({ seq: 3, clic: { x: 40, y: 50, button: 0, ctrl: false, meta: false } });
  assert.equal(eventi.length, 2, 'un clic sinistro chiude e basta');
  assert.equal(sinistro.aperto, null);
});

test('#1450: il contorno della selezione arriva allo strato solo coi numeri, insieme al punto della pagina', async () => {
  const s = new Strato.StratoDelMenu(null);
  s._pronta = async () => true;
  const mostrati = [];
  s.mostra = (_wc, _punto, dati) => { mostrati.push(dati); return false; };
  const frame = { frameTreeNodeId: 7, detached: false, send: () => {} };
  const wc = { id: 1, isDestroyed: () => false };
  const origine = { x: 100, y: 40, zoom: 1 };
  const apri = async (menu) => {
    s.clic = { wc, punto: { x: 100, y: 40 }, nodo: 7, alle: Date.now() };
    await s.apriDa({ wc, frame }, { id: `m${mostrati.length}`, menu: { items: [], ...menu } });
    return mostrati[mostrati.length - 1].menu;
  };
  const buona = await apri({ origine, selezione: { x: 80, y: 30, w: 60, h: 20, riga: 20, html: '<b>' } });
  assert.deepEqual(buona.selezione, { x: 80, y: 30, w: 60, h: 20, riga: 20 });
  assert.deepEqual(buona.origine, origine);
  assert.equal((await apri({ origine, selezione: { x: 'a', y: 30, w: 60, h: 20, riga: 20 } })).selezione, undefined);
  assert.equal((await apri({ selezione: { x: 80, y: 30, w: 60, h: 20, riga: 20 } })).selezione, undefined, 'senza punto della pagina');
  assert.equal(typeof mostrati[0].righeSelezione, 'number');
});

test('#1450: righe dalla selezione dentro i limiti, di serie 2, e dalla chat', () => {
  require('../../src/shared/constants.js');
  require('../../src/shared/preferences.js');
  const C = globalThis.SN_CONST;
  assert.equal(C.DEFAULT_SETTINGS.menuNelloStrato.righeSelezione, 2);
  assert.equal(C.righeSelezione(undefined), 2);
  assert.equal(C.righeSelezione(''), 2);
  assert.equal(C.righeSelezione('3'), 3);
  assert.equal(C.righeSelezione(0), 0);
  assert.equal(C.righeSelezione(99), C.RIGHE_SELEZIONE_LIMITI[1]);
  assert.equal(C.righeSelezione(-4), 0);
  const P = globalThis.SN_PREF;
  assert.deepEqual(P.buildPreferencePartial('menu accanto alla selezione', '3').partial, { menuNelloStrato: { righeSelezione: 3 } });
  assert.match(P.buildPreferencePartial('menu_righe_selezione', '50').rifiuto, /fuori dai limiti/);
});

test('il punto resta dentro la scheda, e senza area o numeri non c\'è punto', () => {
  const area = { x: 0, y: 88, width: 800, height: 600 };
  assert.deepEqual(Strato.puntoNellArea({ x: 120.6, y: 40.2 }, area), { x: 121, y: 40 });
  assert.deepEqual(Strato.puntoNellArea({ x: -5, y: 9000 }, area), { x: 0, y: 599 });
  assert.equal(Strato.puntoNellArea({ x: 'a', y: 1 }, area), null);
  assert.equal(Strato.puntoNellArea({ x: NaN, y: 1 }, area), null);
  assert.equal(Strato.puntoNellArea({ x: 1, y: 1 }, null), null);
  assert.equal(Strato.puntoNellArea(null, area), null);
});

test('#2388: con una spiegazione aperta nello strato Esc va a lei senza chiudere il menu; il segnale di un menu passato non conta', () => {
  const eventi = [];
  const wc = { id: 1, isDestroyed: () => false };
  const { s, ordine } = stratoAperto(wc);
  s.vista = { webContents: { isDestroyed: () => false, focus: () => eventi.push('fuoco'), sendInputEvent: (e) => eventi.push(`${e.type}:${e.keyCode}`) } };
  const esc = { type: 'keyDown', key: 'Escape', code: 'Escape' };
  // Lo strato dice che la spiegazione è aperta: vale solo per il menu di adesso.
  s._spiegazione({ seq: 2, aperta: true });
  assert.equal(s.spiegazioneAperta, false, 'seq di un menu passato');
  s._spiegazione({ seq: 3, aperta: true });
  assert.equal(s.spiegazioneAperta, true);
  assert.equal(s.tasto(esc), true);
  assert.deepEqual(eventi, ['fuoco', 'keyDown:Escape', 'keyUp:Escape']);
  assert.deepEqual(ordine, [], 'il menu resta');
  // Lo stesso Esc torna dallo strato: lì lo decide lui, e il main non lo ripassa né chiude.
  assert.equal(s.tasto(esc), false);
  assert.equal(eventi.length, 3);
  assert.deepEqual(ordine, []);
  // Il secondo Esc chiude il menu.
  assert.equal(s.tasto(esc), true);
  assert.deepEqual(ordine, ['chiuso']);
});

test('#2388: «Spiegami di più» dallo strato arriva al content script col termine, solo dopo un clic e entro il tetto', async () => {
  const mandati = [];
  const s = new Strato.StratoDelMenu(null);
  const frame = { detached: false, send: (_c, d) => mandati.push(d) };
  s.menu = { id: 'm1', pronto: true, frame };
  s.aperto = { seq: 4 };
  globalThis.SN_MSG = { MSG: { STRATO_MENU_ESEGUI: 'esegui' } };
  s.gestoAlle = s.clicAlle = Date.now();
  await s._dalloStrato('strato:esegui', { seq: 4, id: 'm1', inline: 0, piu: ' sinodo ' });
  assert.deepEqual(mandati, [{ type: 'esegui', id: 'm1', inline: 0, piu: 'sinodo' }]);
  await s._dalloStrato('strato:esegui', { seq: 4, id: 'm1', inline: 0, piu: 'x'.repeat(2001) });
  await s._dalloStrato('strato:esegui', { seq: 4, id: 'm1', inline: 0, piu: '   ' });
  s.clicAlle = 0;
  await s._dalloStrato('strato:esegui', { seq: 4, id: 'm1', inline: 0, piu: 'sinodo' });
  assert.equal(mandati.length, 1, 'termine troppo lungo, vuoto o senza clic: niente');
});

// #3215 — la pila degli avvisi sta sotto lo strato: sa dove sono i pannelli del menu aperto, in px della finestra, e
// chiuso il menu non ne resta nessuno.
test('i pannelli del menu aperto arrivano alla pila in px della finestra, e chiuso il menu spariscono', () => {
  let avvisata = 0;
  const win = { isDestroyed: () => false, webContents: { id: 'cornice' } };
  const s = new Strato.StratoDelMenu(win, { zoneCambiate: () => { avvisata += 1; } });
  s._vista = () => null;
  s.vista = { webContents: { getZoomFactor: () => 1, isDestroyed: () => false } };
  s.aperto = { wc: { id: 1 }, punto: { x: 0, y: 0 }, area: { x: 10, y: 88, width: 800, height: 600 }, seq: 4, pannelli: [] };
  assert.deepEqual(s.zone(), []);
  // Di un menu già chiuso: non vale.
  s._pannelli({ seq: 3, zone: [{ x: 1, y: 1, w: 50, h: 50 }] });
  assert.deepEqual(s.zone(), []);
  assert.equal(avvisata, 0);
  s._pannelli({ seq: 4, zone: [{ x: 600, y: 400, w: 190, h: 180 }, { x: 'a', y: 0, w: 5, h: 5 }, { x: 0, y: 0, w: 0, h: 9 }, null] });
  assert.deepEqual(s.zone(), [{ x: 610, y: 488, w: 190, h: 180 }]);
  assert.equal(avvisata, 1);
  s.vista = null;
  s.nascondi();
  assert.deepEqual(s.zone(), []);
  assert.equal(avvisata, 2);
});
