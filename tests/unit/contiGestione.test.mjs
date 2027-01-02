// I conti di Gestione che guidano l'owner (#4302): un numero sbagliato qui si legge come vero.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const m of ['feedbackStatus', 'mittenti', 'memoGestione', 'manageReview', 'feedbackAndamento', 'contiGestione']) require(`../../src/shared/${m}.js`);
const C = globalThis.SN_CONTI_GESTIONE;

const a = (g, h = 12, m = 0) => new Date(2027, 0, g, h, m).getTime();
const ADESSO = a(13, 15); // mercoledì

test('oggi conta da mezzanotte e confronta con ieri alla stessa ora; un riaperto non è risolto', () => {
  const o = C.oggi([
    { _id: 'x1', status: 'unlabeled', createdAt: new Date(a(13, 9)).toISOString() },
    { _id: 'x2', status: 'unlabeled', createdAt: a(12, 9) },
    { _id: 'x3', status: 'unlabeled', createdAt: a(12, 20) },
    { _id: 'r1', status: 'done', createdAt: a(2), resolvedAt: a(13, 1), fusoIl: a(13, 1), fusioneSha: 'aa' },
    { _id: 'r2', status: 'done', createdAt: a(2), resolvedAt: a(13, 2), fusoIl: a(13, 2), fusioneSha: 'aa' },
    { _id: 'r3', status: 'todo', createdAt: a(2), resolvedAt: a(13, 3) },
  ], ADESSO);
  assert.deepEqual(o.arrivati, { n: 1, ids: ['x1'], ieri: 1 });
  assert.deepEqual([o.risolti.n, o.risolti.ids], [2, ['r1', 'r2']]);
  // Due feedback chiusi dalla stessa fusione: una fusione sola, e il clic li apre tutti e due.
  assert.deepEqual([o.fusi.n, o.fusi.ids], [1, ['r1', 'r2']]);
});

test('le fusioni per periodo: il presente è parziale, prima della prima fusione non si sa', () => {
  const fb = [{ _id: 'f1', fusoIl: a(11, 23), fusioneSha: 'aa' }, { _id: 'f2', fusoIl: a(13, 0, 5), fusioneSha: 'bb' }];
  const g = C.fusioni(fb, { passo: 'giorno', quanti: 4, adesso: ADESSO });
  assert.deepEqual(g.map((v) => [v.nome, v.valore]), [['10 gen', null], ['11 gen', 1], ['12 gen', 0], ['13 gen', 1]]);
  assert.deepEqual(g.map((v) => !!v.parziale), [false, false, false, true]);
  const s = C.fusioni(fb, { passo: 'settimana', quanti: 2, adesso: ADESSO });
  assert.deepEqual(s.map((v) => [v.nome, v.valore, v.ids]), [['dal 4 gen', null, []], ['dal 11 gen', 2, ['f1', 'f2']]]);
});

test('la ricerca per numero distingue chi non esiste da chi non è ancora arrivato', () => {
  const fb = [{ _id: 'a', seq: 3871 }, { _id: 'b', seq: 3871, subSeq: 1 }, { _id: 'c', seq: 4302 }];
  assert.deepEqual(C.perNumero(fb, ' #3871 ').trovati.map((f) => f._id), ['a']);
  assert.deepEqual(C.perNumero(fb, '3871.1').trovati.map((f) => f._id), ['b']);
  assert.equal(C.perNumero(fb, '99').recente, false);
  assert.equal(C.perNumero(fb, '4410').recente, true);
  assert.equal(C.perNumero(fb, 'crash 3871'), null);
});
