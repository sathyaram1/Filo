// Le code di ciò che si è scritto col server in manutenzione (#2825): restano su disco, partono da sole, si rileggono e si
// ritirano, e quella che il server poi rifiuta tiene il suo testo finché una pagina non l'ha rimesso nel campo.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const { risposte: P, riaperture: R } = require(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main', 'services', 'codeManutenzione.js'));

let disco;
let mandate;
let esiti;
let risposta;
const avvia = () => P.init({
  riprovaMs: 3600000,
  manda: async (d) => { mandate.push(d); return typeof risposta === 'function' ? risposta(d) : risposta; },
  esito: (v) => esiti.push(v),
});
const CHIUSO = { ok: false, error: 'in manutenzione', manutenzione: true, riprovabile: true };

beforeEach(() => {
  P._azzera();
  disco = null;
  mandate = [];
  esiti = [];
  risposta = CHIUSO;
  globalThis.SN_STORAGE = { getRaw: async (_k, d) => (disco ? JSON.parse(disco) : d), setRaw: async (_k, v) => { disco = JSON.stringify(v); } };
  avvia();
});

test('resta finché il server è chiuso, sopravvive a un riavvio e parte una volta sola', async () => {
  await P.accoda('D-7', { op: 'rispondi', id: 'D-7', testo: 'procedi', scelta: 1 });
  await P.riprova();
  await P.riprova();
  assert.deepEqual(await P.elenco(), [{ id: 'D-7', testo: 'procedi', scelta: 1 }], 'chi la riapre rilegge scelta e parole');
  P._azzera();
  avvia();
  risposta = { ok: true };
  await P.riprova();
  await P.riprova();
  assert.equal(mandate.length, 3);
  assert.deepEqual(mandate[2], { op: 'rispondi', id: 'D-7', testo: 'procedi', scelta: 1 });
  assert.deepEqual(esiti, [{ id: 'D-7', ok: true, testo: 'procedi' }]);
  assert.deepEqual(await P.elenco(), []);
  assert.deepEqual(JSON.parse(disco), []);
});

test('una rifiutata non riparte, tiene il testo e sparisce quando la pagina l’ha ripreso', async () => {
  await P.accoda('D-8', { op: 'rispondi', id: 'D-8', testo: 'le mie parole' });
  risposta = { ok: false, error: 'La domanda è già chiusa.', riprovabile: false };
  await P.riprova();
  await P.riprova();
  assert.equal(mandate.length, 1);
  assert.deepEqual(esiti, [{ id: 'D-8', ok: false, testo: 'le mie parole', errore: 'La domanda è già chiusa.' }]);
  assert.deepEqual(await P.elenco(), [{ id: 'D-8', testo: 'le mie parole', errore: 'La domanda è già chiusa.' }]);
  await P.togli('D-8');
  assert.deepEqual(await P.elenco(), []);
});

test('una ritirata non parte più e ridà le sue parole; una già partita dice che è tardi', async () => {
  await P.accoda('D-10', { op: 'rispondi', id: 'D-10', testo: 'ci ripenso' });
  assert.equal((await P.ritira('D-10')).testo, 'ci ripenso');
  risposta = { ok: true };
  await P.riprova();
  assert.equal(mandate.length, 0);
  assert.deepEqual(JSON.parse(disco), []);
  assert.equal(await P.ritira('D-10'), null);

  // Ritirata mentre sta partendo: vale quello che ha detto il server.
  await P.accoda('D-11', { op: 'rispondi', id: 'D-11', testo: 'in volo' });
  let libera;
  risposta = () => new Promise((r) => { libera = r; });
  const giro = P.riprova();
  while (!libera) await new Promise((r) => { setImmediate(r); });
  const tardi = P.ritira('D-11');
  libera({ ok: true });
  assert.equal(await tardi, null);
  await giro;
  assert.deepEqual(esiti.map((e) => [e.id, e.ok]), [['D-11', true]]);
});

test('le due code non si mescolano', async () => {
  const chiavi = new Map();
  globalThis.SN_STORAGE = { getRaw: async (k, d) => (chiavi.has(k) ? JSON.parse(chiavi.get(k)) : d), setRaw: async (k, v) => { chiavi.set(k, JSON.stringify(v)); } };
  R._azzera();
  await P.accoda('D-12', { op: 'consiglio', ids: ['D-12'] });
  await R.accoda('fb-1', { id: 'fb-1', testo: 'ancora rotto' });
  assert.deepEqual(await P.elenco(), [{ id: 'D-12', testo: '', consiglio: true }]);
  assert.deepEqual(await R.elenco(), [{ id: 'fb-1', testo: 'ancora rotto' }]);
  assert.equal(chiavi.size, 2);
  R._azzera();
});

test('la seconda risposta alla stessa domanda prende il posto della prima, anche se quella stava partendo', async () => {
  await P.accoda('D-9', { id: 'D-9', testo: 'prima' });
  risposta = async (d) => {
    if (d.testo === 'prima') { await P.accoda('D-9', { id: 'D-9', testo: 'seconda' }); return { ok: false, error: 'no', riprovabile: false }; }
    return { ok: true };
  };
  await P.riprova();
  assert.deepEqual(await P.elenco(), [{ id: 'D-9', testo: 'seconda' }]);
  await P.riprova();
  assert.deepEqual(esiti.map((e) => [e.ok, e.testo]), [[true, 'seconda']]);
});
