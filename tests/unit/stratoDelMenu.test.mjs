// Sentinella (#1053, #1055): lo strato del menu del tasto destro è acceso di serie e lo spegne solo l'interruttore delle
// Preferenze (o FILO_STRATO_MENU=0 nelle prove); il punto che riceve sta sempre dentro la scheda.
// Regole: patterns/il-menu-del-tasto-destro-sta-in-uno-strato-sopra-la-scheda.md

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Strato = require('../../src/main/stratoDelMenu.js');

// Le impostazioni che _apri chiede al main: qui non serve il main vero.
require.cache[require.resolve('../../src/main/services/handlers.js')] = {
  id: 'handlers', filename: 'handlers', loaded: true, exports: { getEffectiveSettings: async () => ({}) },
};

async function conAmbiente(valore, fn) {
  const prima = process.env.FILO_STRATO_MENU;
  if (valore === undefined) delete process.env.FILO_STRATO_MENU; else process.env.FILO_STRATO_MENU = valore;
  try { return await fn(); } finally {
    if (prima === undefined) delete process.env.FILO_STRATO_MENU; else process.env.FILO_STRATO_MENU = prima;
    Strato.segui({});
  }
}

test('acceso di serie, spento solo da menuNelloStrato.enabled false; FILO_STRATO_MENU lo forza', async () => {
  assert.equal(Strato.ACCESO_DI_SERIE, true);
  require('../../src/shared/constants.js');
  assert.equal(globalThis.SN_CONST.DEFAULT_SETTINGS.menuNelloStrato.enabled, true);
  await conAmbiente(undefined, () => {
    Strato.segui({});
    assert.equal(Strato.acceso(), true, 'senza impostazione');
    Strato.segui({ menuNelloStrato: { enabled: true } });
    assert.equal(Strato.acceso(), true);
    Strato.segui({ menuNelloStrato: { enabled: false } });
    assert.equal(Strato.acceso(), false, 'l\'interruttore su «menu di prima»');
  });
  await conAmbiente('', () => {
    Strato.segui({ menuNelloStrato: { enabled: false } });
    assert.equal(Strato.acceso(), false, 'vuoto segue le impostazioni');
  });
  await conAmbiente('1', () => {
    Strato.segui({ menuNelloStrato: { enabled: false } });
    assert.equal(Strato.acceso(), true);
  });
  await conAmbiente('0', () => {
    Strato.segui({});
    assert.equal(Strato.acceso(), false);
  });
});

test('dalla chat si torna al menu di prima e si rimette sopra la pagina, senza conferma', () => {
  require('../../src/shared/constants.js');
  require('../../src/shared/preferences.js');
  const P = globalThis.SN_PREF;
  const via = P.buildPreferencePartial('menu sopra la pagina', 'no');
  assert.deepEqual(via.partial, { menuNelloStrato: { enabled: false } });
  assert.equal(via.costo, 1);
  assert.deepEqual(P.buildPreferencePartial('menu sopra la pagina', 'sì').partial, { menuNelloStrato: { enabled: true } });
  assert.equal(P.buildPreferencePartial('menu_nello_strato', 'boh'), null);
});

test('spento, non nasce nessuna vista e non si apre; riacceso dalle impostazioni la vista nasce', async () => {
  await conAmbiente(undefined, () => {
    Strato.segui({ menuNelloStrato: { enabled: false } });
    const ascolti = [];
    const win = { once: (n) => ascolti.push(n), on: (n) => ascolti.push(n), isDestroyed: () => false, webContents: null };
    const s = new Strato.StratoDelMenu(win, { schedaAttiva: () => null, area: () => ({ x: 0, y: 0, width: 10, height: 10 }) });
    assert.ok(ascolti.includes('closed') && ascolti.includes('blur'), 'gli ascolti ci sono anche spento');
    assert.equal(s.mostra({ isDestroyed: () => false }, { x: 1, y: 1 }), false);
    assert.equal(s._vista(), null);
    assert.equal(s.vista, null);
    let nate = 0;
    s._vista = () => { nate += 1; return null; };
    Strato.segui({ menuNelloStrato: { enabled: true } });
    assert.equal(nate, 1, 'girato l\'interruttore la vista nasce');
  });
});

test('la risposta ad APRI: mostrato solo quando lo strato ha disegnato, chiuso se l\'utente l\'ha chiuso prima', async () => {
  await conAmbiente('1', async () => {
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
  });
});

test('un\'altra scheda davanti mentre lo strato carica: il menu in arrivo risponde «chiuso», non apre la riserva', async () => {
  await conAmbiente('1', async () => {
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
});

test('una pagina di Filo apre lo strato anche senza tasto destro, al suo punto per lo zoom; un sito o un riquadro no', async () => {
  await conAmbiente('1', async () => {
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

test('#1054.2: la rotella fuori dal menu normale arriva alla scheda prima che il menu si chiuda, una volta', async () => {
  await conAmbiente('1', () => {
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
});

test('#1054.2: senza un gesto vero sullo strato, o per un menu vecchio, la rotella non arriva alla scheda', async () => {
  await conAmbiente('1', () => {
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
});

test('#1054.3: un clic fuori che apre il menu nuovo lo rigioca come tasto destro, dopo la chiusura', async () => {
  await conAmbiente('1', () => {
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
});

test('#1450: il contorno della selezione arriva allo strato solo coi numeri, insieme al punto della pagina', async () => {
  await conAmbiente('1', async () => {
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
});

test('#1450: righe dalla selezione dentro i limiti, di serie 2; dalla chat e nel registro dei cambi', () => {
  require('../../src/shared/constants.js');
  require('../../src/shared/preferences.js');
  require('../../src/shared/cambi.js');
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
