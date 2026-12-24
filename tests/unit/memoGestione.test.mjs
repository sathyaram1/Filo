// #3413: i conti della Gestione si fanno una volta per passaggio, e un cambio di riga o di fusione li rifà: la scheda
// dopo il cambio è quella giusta. Regole in src/shared/memoGestione.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/shared/feedbackTransitions.js';
import '../../src/shared/feedbackStatus.js';
import '../../src/shared/memoGestione.js';
import '../../src/shared/manageReview.js';

const MR = globalThis.SN_MANAGE_REVIEW;
const M = globalThis.SN_MEMO_GESTIONE;

const richiesta = (id, extra = {}) => ({ id: `r-${id}`, feedbackId: id, num: '#7', branch: 'worker/x', used: false, createdAtMs: 1, expiresAtMs: Date.now() + 1e9, ...extra });
const vuote = () => ({ pending: [], failed: [], recent: [], preapproved: [] });
const conMemo = (o) => ({ ...o, memo: M.creaMemo(o) });

test('una riga cambiata sul posto cambia scheda al passaggio dopo', () => {
  const fb = { _id: 'a', seq: 7, status: 'todo' };
  const o = { fusioni: vuote() };
  assert.equal(MR.manageTabFor(fb, conMemo(o)), 'queue');
  fb.status = 'archived';
  assert.equal(MR.manageTabFor(fb, conMemo(o)), 'archived');
});

test('una fusione che arriva o si chiude sposta la riga, anche con un memo rimasto in mano a qualcuno', () => {
  const fb = { _id: 'a', seq: 7, status: 'todo' };
  const prima = conMemo({ fusioni: vuote() });
  assert.equal(MR.manageTabFor(fb, prima), 'queue');
  const arrivata = { ...vuote(), pending: [richiesta('a')] };
  assert.equal(MR.manageTabFor(fb, { ...prima, fusioni: arrivata }), 'waiting', 'il memo di altre fusioni non risponde');
  assert.equal(MR.manageTabFor(fb, conMemo({ fusioni: arrivata })), 'waiting');
  assert.equal(MR.manageTabFor(fb, conMemo({ fusioni: vuote() })), 'queue');
});

test('nello stesso passaggio un giudizio si calcola una volta sola per riga', () => {
  const o = conMemo({ fusioni: vuote() });
  const fb = { _id: 'a' };
  let conti = 0;
  const chiedi = (r) => M.daMemo('prova', r, o, () => { conti += 1; return conti; });
  assert.deepEqual([chiedi(fb), chiedi(fb), chiedi({ _id: 'a' })], [1, 1, 2], 'la riga è l\'oggetto, non l\'id');
  assert.equal(M.daMemo('prova', fb, {}, () => 'fresco'), 'fresco', 'senza memo si ricalcola');
});

test('l\'indice delle fusioni segue l\'elenco, per id e per numero, nell\'ordine dell\'elenco', () => {
  const elenco = [richiesta('b'), { id: 'n', num: '#7' }, richiesta('a')];
  const di = (...k) => M.richiesteCon(elenco, k).map((r) => r.id);
  assert.deepEqual(di('id:a', 'num:7'), ['n', 'r-a'], 'chi ha un id non risponde per numero');
  elenco.push(richiesta('a', { id: 'nuova' }));
  assert.deepEqual(di('id:a'), ['r-a', 'nuova']);
  assert.deepEqual(M.richiesteCon(null, ['id:a']), []);
});

test('la chiave d\'ordine si calcola una volta per riga, e i pari restano com\'erano', () => {
  const righe = Array.from({ length: 200 }, (_, i) => ({ i, k: i % 3 }));
  let conti = 0;
  const out = M.ordinaPer(righe, (r) => { conti += 1; return r.k; }, (a, b) => a - b);
  assert.equal(conti, 200);
  assert.deepEqual(out, [0, 1, 2].flatMap((k) => righe.filter((r) => r.k === k)));
});
