// `manutentore leggi <N> --breve` (#3347): la richiesta porta `breve`, il numero si trova anche dopo l'opzione, e un
// server che non la conosce ancora lo si dice invece di spacciare la lettura intera per breve.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const M = await import('../../scripts/manutentore.mjs');
const CHIAVE = { env: { FILO_MANUTENTORE_KEY: 'chiave-di-prova' }, root: cartellaTemporanea('manutentore-leggi-breve') };

function serverFinto(t, risposta) {
  const corpi = [];
  const prima = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    corpi.push(JSON.parse(init.body));
    return { status: 200, ok: true, text: async () => JSON.stringify(risposta) };
  };
  const out = []; const err = [];
  const [l, e] = [console.log, console.error];
  console.log = (...a) => out.push(a.join(' ')); console.error = (...a) => err.push(a.join(' '));
  t.after(() => { globalThis.fetch = prima; console.log = l; console.error = e; });
  return { corpi, out, err };
}

test('leggi --breve chiede la lettura breve, col numero prima o dopo l’opzione, e stampa quello che il server dà', async (t) => {
  const s = serverFinto(t, { ok: true, scheda: { num: '3347' }, breve: { avviso: 'Lettura breve: manca il testo (10 caratteri).' } });
  assert.equal(await M.main(['leggi', '3347', '--breve'], CHIAVE), 0);
  assert.equal(await M.main(['leggi', '--breve', '#3347'], CHIAVE), 0);
  assert.deepEqual(s.corpi.map((c) => [c.op, c.dati]), [['leggi', { numero: '3347', breve: true }], ['leggi', { numero: '3347', breve: true }]]);
  assert.match(s.out.join('\n'), /Lettura breve: manca il testo/);
  assert.deepEqual(s.err, []);
});

test('leggi senza --breve resta la lettura intera; un server che ignora --breve lo fa sapere', async (t) => {
  const s = serverFinto(t, { ok: true, scheda: { num: '3347' }, testo: 'tutto' });
  assert.equal(await M.main(['leggi', '3347'], CHIAVE), 0);
  assert.deepEqual(s.corpi[0].dati, { numero: '3347' });
  assert.deepEqual(s.err, []);
  assert.equal(await M.main(['leggi', '3347', '--breve'], CHIAVE), 0);
  assert.match(s.err.join('\n'), /il server non conosce ancora la lettura breve/);
  assert.equal(await M.main(['leggi', '--breve'], CHIAVE), 1, 'senza numero: rifiutato, niente richiesta');
  assert.equal(await M.main(['leggi', '3347', '--brev'], CHIAVE), 1, 'un’opzione sbagliata non dà la lettura intera di nascosto');
  assert.match(s.err.join('\n'), /leggi non conosce --brev \(conosce --breve, --ticket\)/);
  assert.equal(s.corpi.length, 2);
});

test('npm che si prende --breve (senza il doppio trattino) non lo perde', async (t) => {
  const s = serverFinto(t, { ok: true, scheda: { num: '3347' }, breve: { avviso: 'x' } });
  assert.equal(await M.main(['leggi', '3347'], { ...CHIAVE, env: { ...CHIAVE.env, npm_config_breve: 'true' } }), 0);
  assert.deepEqual(s.corpi[0].dati, { numero: '3347', breve: true });
});
