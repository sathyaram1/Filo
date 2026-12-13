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
    const prima = Date.now();
    const [r1, r2] = await Promise.all([
      s.apriDa({ wc: conSito, frame: sito }, { id: 'b', menu }),
      s.apriDa({ wc, frame: riquadro }, { id: 'c', menu }),
    ]);
    assert.deepEqual([r1, r2], [{ ok: false }, { ok: false }]);
    assert.equal(mostrati.length, 1, 'niente strato senza tasto destro');
    assert.ok(Date.now() - prima >= 900, 'aspettati come prima');
    // La pagina dello strato stessa non apre un menu.
    const strato = { ...principale, url: 'filo://menu/' };
    assert.deepEqual(await s.apriDa({ wc: { ...wc, mainFrame: strato }, frame: strato }, { id: 'd', menu }), { ok: false });
    assert.equal(mostrati.length, 1);
  });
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
