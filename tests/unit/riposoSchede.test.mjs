// Quali schede ferme lasciano la memoria (src/main/tabs/riposo.js): mai le ultime usate, mai le protette, mai a metà.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { daAddormentare, SVEGLIE, uso, RiposoSchede, contaLeDomande, domandeInVolo } = require('../../src/main/tabs/riposo.js');
require('../../src/shared/constants.js');
const C = globalThis.SN_CONST;

const ORA = Date.parse('2026-12-22T12:00:00Z');
const MIN = 60_000;
const scheda = (id, minutiFa, altro = {}) => ({ id, usata: ORA - minutiFa * MIN, protetta: false, maiVista: false, pronta: true, ...altro });
const riposa = (schede, minuti = 30) => daAddormentare(schede, { ora: ORA, minuti });

test('riposano le ferme da più del tempo scelto, dalla meno usata', () => {
  const schede = [scheda('davanti', 0), scheda('a', 5), scheda('b', 10), scheda('c', 31), scheda('d', 300), scheda('e', 29)];
  assert.deepEqual(riposa(schede), ['d', 'c']);
  assert.deepEqual(riposa(schede, 20), ['d', 'c', 'e']);
});

test('le ultime usate restano sveglie anche se ferme da ore', () => {
  const schede = Array.from({ length: SVEGLIE + 2 }, (_, i) => scheda(`s${i}`, 600 + i));
  assert.deepEqual(riposa(schede), [`s${SVEGLIE + 1}`, `s${SVEGLIE}`]);
});

test('una scheda riaperta e mai guardata riposa appena è pronta, non prima', () => {
  const sveglie = [scheda('x', 0), scheda('y', 1), scheda('z', 2)];
  assert.deepEqual(riposa([...sveglie, scheda('mai', 3, { maiVista: true })]), ['mai']);
  assert.deepEqual(riposa([...sveglie, scheda('mai', 3, { maiVista: true, pronta: false })]), []);
});

test('una scheda protetta non riposa mai, e non toglie il posto a una sveglia', () => {
  const schede = [scheda('x', 0), scheda('y', 1), scheda('z', 2), scheda('testo', 900, { protetta: true, maiVista: true }), scheda('ferma', 900)];
  assert.deepEqual(riposa(schede), ['ferma']);
});

test('l\'impostazione: accesa di serie a 30 minuti, i limiti tengono, un valore illeggibile prende quello di serie', () => {
  assert.deepEqual(C.schedeFerme(undefined), { attivo: true, minuti: 30 });
  assert.deepEqual(C.schedeFerme({ attivo: false, minuti: 5000 }), { attivo: false, minuti: 1440 });
  assert.deepEqual(C.schedeFerme({ minuti: '' }), { attivo: true, minuti: 30 });
  assert.deepEqual(C.schedeFerme({ minuti: 0 }), { attivo: true, minuti: 1 });
});

test('una pagina riaperta e ancora occupata si riprova subito, non al giro dopo; una guardata o ostinata no', () => {
  const r = new RiposoSchede();
  let ripassi = 0;
  r._ripassaFraPoco = () => { ripassi += 1; };
  r.tabs = [{ id: 'dietro', _dallaSessione: true }, { id: 'guardata', _dallaSessione: true, _vistaDavanti: true }, { id: 'nata oggi' }];
  r._riprovaIlRiposo('guardata');
  r._riprovaIlRiposo('nata oggi');
  assert.equal(ripassi, 0);
  r._riprovaIlRiposo('dietro');
  assert.equal(ripassi, 1);
  for (let i = 0; i < 50; i += 1) r._riprovaIlRiposo('dietro');
  assert.ok(ripassi < 10, `${ripassi} tentativi`);
});

test('una domanda in volo si vede finché la pagina non risponde o rifiuta, e chi chiede riceve la sua risposta', async () => {
  const sciogli = [];
  const wc = Object.fromEntries(['executeJavaScript', 'executeJavaScriptInIsolatedWorld', 'capturePage']
    .map((nome) => [nome, (x) => new Promise((si, no) => { sciogli.push({ si: () => si(`${nome} ${x}`), no }); })]));
  let navigata;
  wc.on = (ev, fn) => { assert.equal(ev, 'did-navigate'); navigata = fn; };
  contaLeDomande(wc);
  contaLeDomande(wc);
  assert.equal(domandeInVolo(wc), false);
  const a = wc.executeJavaScript('uno');
  const b = wc.capturePage('due');
  assert.equal(domandeInVolo(wc), true);
  sciogli[0].si();
  assert.equal(await a, 'executeJavaScript uno');
  assert.equal(domandeInVolo(wc), true);
  sciogli[1].no(new Error('niente foto'));
  await assert.rejects(b, /niente foto/);
  assert.equal(domandeInVolo(wc), false);
  // Cambiata la pagina, quella di prima non risponde più.
  wc.executeJavaScript('tre');
  assert.equal(domandeInVolo(wc), true);
  navigata();
  assert.equal(domandeInVolo(wc), false);
  wc.executeJavaScript('quattro');
  assert.equal(domandeInVolo(wc), true);
});

test('il tempo si conta da quando la scheda è servita l\'ultima volta: lasciata, toccata, letta da Filo, aperta dietro', () => {
  const aperta = new Date(ORA - 10 * MIN).toISOString();
  assert.equal(uso({ lastActiveAt: null, lastInteractionAt: null, openedAt: aperta }), ORA - 10 * MIN);
  assert.equal(uso({ lastActiveAt: ORA - 120 * MIN, lastInteractionAt: ORA - 3 * MIN, openedAt: aperta }), ORA - 3 * MIN);
  assert.equal(uso({ lastActiveAt: ORA - 120 * MIN, lastInteractionAt: ORA - 50 * MIN, _lasciataAlle: ORA - MIN }), ORA - MIN);
  assert.equal(uso({ lastActiveAt: ORA - 120 * MIN, _lettaDaFilo: ORA - 2 * MIN }), ORA - 2 * MIN);
  assert.equal(uso({ _dallaSessione: true, openedAt: aperta }), 0);
});

test('senza rete nessuna scheda riposa; appena aperto si riprova subito, perché Windows può dirsi senza rete per un attimo', () => {
  const dove = require.resolve('electron');
  const prima = require.cache[dove];
  require.cache[dove] = { exports: { net: { isOnline: () => false }, webContents: { getAllWebContents: () => [] } }, loaded: true, id: dove, filename: dove };
  try {
    const r = new RiposoSchede();
    let ripassi = 0;
    r._ripassaFraPoco = () => { ripassi += 1; };
    Object.assign(r, { _riposo: { attivo: true, minuti: 30 }, win: { isDestroyed: () => false }, addormenta: () => assert.fail('spenta senza rete') });
    r._giroRiposo();
    assert.equal(ripassi, 1);
    for (let i = 0; i < 50; i += 1) r._giroRiposo();
    assert.ok(ripassi < 10, `${ripassi} ripassi`);
  } finally { if (prima) require.cache[dove] = prima; else delete require.cache[dove]; }
});
