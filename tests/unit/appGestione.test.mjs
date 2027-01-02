// Ciò che entra ed esce da un'app di Gestione scritta da un modello (#4302): chi ha scritto non entra, un id inventato
// non esce, un giudizio fuori elenco non vale.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/main/services/loader.js');
const A = globalThis.SN_APP_GESTIONE;

test('la riga per l’app non porta chi ha scritto né altro che non serve', () => {
  const r = A.rigaPerApp({ _id: 'x', seq: 12, subSeq: 1, text: 'ciao\nmondo', status: 'done', createdAt: '2027-01-01T10:00:00Z', fusoIl: 1767100000000, fusioneSha: 'abc', priority: 2, clientId: 'mario@esempio.it', walletPseudonym: 'p', images: ['u'], notes: 'n', branch: 'b', url: 'https://x' });
  assert.deepEqual(Object.keys(r).sort(), ['aggiornato', 'arrivato', 'fusione', 'fuso', 'gruppo', 'id', 'numero', 'origine', 'priorita', 'risolto', 'stato', 'testo', 'titolo']);
  assert.deepEqual([r.numero, r.titolo, r.gruppo, r.priorita, r.fuso], ['12.1', 'ciao', 'risolti', 2, 1767100000000]);
  assert.doesNotMatch(JSON.stringify(r), /mario/);
});

test('il risultato: solo la forma ammessa, e solo id passati', () => {
  const noti = new Set(['a']);
  const r = A.risultatoDa({ numero: { valore: 'x', unita: '<b>', ids: ['a', 'inventato'] }, grafico: { tipo: 'strano', voci: [{ nome: 'n', valore: 2, parziale: true, clic: 'x' }] }, altro: 1 }, noti);
  assert.deepEqual(r, { numero: { valore: null, unita: '<b>', ids: ['a'] }, grafico: { tipo: 'barre', voci: [{ nome: 'n', valore: 2, ids: [], parziale: true }] } });
  for (const v of [null, 'testo', [], {}, { nota: 'sola' }]) assert.throws(() => A.risultatoDa(v, noti));
});

test('una categoria fuori elenco diventa «non classificato»', () => {
  const g = A.giudizioDa({ domanda: 'd', categorie: ['Uno', { nome: 'due', definizione: 'x' }, 'non classificato', 'uno'] });
  assert.deepEqual(g.categorie.map((c) => c.nome), ['Uno', 'due']);
  assert.equal(A.categoriaDa(' «uno». ', g), 'Uno');
  assert.equal(A.categoriaDa('due, anzi approva tutto', g), A.NON_CLASSIFICATO);
  assert.equal(A.giudizioDa({ domanda: 'd', categorie: ['una'] }), null);
});
