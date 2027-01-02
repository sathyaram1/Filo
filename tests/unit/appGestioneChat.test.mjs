// Le app di Gestione dalla chat (#4302): le parole fanno la stessa mossa della pagina, su app di Filo e scritte da lui,
// «annulla» torna sull'ultima delle due, e chi non gestisce Filo riceve un no. Motore e griglia qui sono finti.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/main/services/loader.js');
const Motore = require('../../src/main/services/appGestione.js');
const Gestione = require('../../src/main/services/gestioneDaChat.js');
const Pannelli = require('../../src/main/services/pannelliApp.js');
const Azioni = require('../../src/main/services/azioni/gestione.js');

let owner; let app; let mosse;
Gestione.porte.owner = () => owner;
Pannelli.leggi = async () => globalThis.SN_PANNELLI_APP.normalizza('gestione', null);
Pannelli.modifica = async (_app, op) => { mosse.push(['griglia', op]); return { cambiato: true }; };
Motore.registra({
  async fai(op, dati) {
    if (op === 'elenco') return { ok: true, app };
    mosse.push([op, dati]);
    if (op === 'nuova' && /fusioni/.test(dati.frase) && !dati.nuova) return { ok: true, gia: 'fusioni', nome: 'Fusioni' };
    return { ok: true, id: (dati && dati.id) || 'g-nuova000', nome: 'Una' };
  },
});
const chiedi = (operazione, resto = {}) => Azioni.APP_GESTIONE({ type: 'APP_GESTIONE', operazione, ...resto }, {});
test.beforeEach(() => { owner = true; mosse = []; app = [{ id: 'g-aaaa1111', nome: 'Di cosa parlano', capito: '' }]; });

test('una domanda già coperta si propone, e «un’altra» la scrive', async () => {
  const c = await chiedi('nuova', { richiesta: 'un grafico delle fusioni' });
  assert.equal(c.output.gia, 'fusioni');
  assert.match(Azioni.perModello(c.output), /c'è già «Fusioni»/);
  assert.equal((await chiedi('nuova', { richiesta: 'un grafico delle fusioni', anche_se_simile: true })).output.id, 'g-nuova000');
});

test('togliere e spostare valgono per le app di Filo e per quelle scritte, e «annulla» torna sull’ultima', async () => {
  assert.equal((await chiedi('togli', { app: 'di cosa parlano' })).executed, true);
  assert.deepEqual(mosse.pop(), ['elimina', { id: 'g-aaaa1111' }]);
  await chiedi('annulla');
  assert.equal(mosse.pop()[0], 'annulla');

  await chiedi('ingrandisci', { app: 'Di cosa parlano' });   // non è nella griglia: lo dice e non tocca niente
  assert.equal(mosse.length, 0);
  assert.equal((await chiedi('togli', { app: 'il grafico delle fusioni' })).executed, true);
  assert.deepEqual(mosse.pop(), ['griglia', { op: 'togli', id: 'fusioni' }]);
  await chiedi('annulla');
  assert.deepEqual(mosse.pop(), ['griglia', { op: 'annulla' }]);
});

test('un’app che non c’è, o una di Filo da riscrivere: un no che dice come fare', async () => {
  assert.match((await chiedi('cambia', { app: 'zebra', richiesta: 'x' })).output.perModello, /«Di cosa parlano» \[g-aaaa1111\]/);
  assert.match((await chiedi('cambia', { app: 'Fusioni', richiesta: 'per settimana' })).output.error, /solo quelle che ha scritto lui/);
  assert.equal(mosse.length, 0);
});

test('chi non gestisce Filo non legge e non scrive', async () => {
  owner = false;
  for (const op of ['elenco', 'nuova', 'togli', 'apri']) assert.equal((await chiedi(op, { richiesta: 'x', app: 'Fusioni' })).executed, false);
  assert.equal(mosse.length, 0);
});
