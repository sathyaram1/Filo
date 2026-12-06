// Cosa parte dopo la consegna, per classe di rischio (#2506): sguardo, verifica col mandato corto e chiusura, catena.
// La stessa regola la usano il server (bake del modulo) e la Gestione.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/shared/consegna.js';

const C = globalThis.SN_CONSEGNA;

test('partenza: visibile allo sguardo, nascosto a una verifica con bilanci 2/1/0, irreparabile alla catena; sforzo alto', () => {
  const r = C.regoleClassi(undefined);
  assert.deepEqual({ ...r.visibile }, { parte: 'sguardo', sforzo: 'high', cap3: null, cap2: null, cap1: null });
  assert.deepEqual({ ...r.nascosto }, { parte: 'verifica', sforzo: 'high', cap3: 2, cap2: 1, cap1: 0 });
  assert.deepEqual({ ...r.irreparabile }, { parte: 'catena', sforzo: 'high', cap3: null, cap2: null, cap1: null });
});

test('le scelte dell\'owner valgono; un valore che non vale prende la partenza, un bilancio tolto torna a quelli generali', () => {
  const r = C.regoleClassi({
    visibile: { parte: 'verifica', sforzo: 'medium', cap3: 1 },
    nascosto: { parte: 'boh', sforzo: 'ultra', cap3: 99, cap2: '' },
    irreparabile: { cap3: 4, cap2: 2, cap1: 1 },
  });
  assert.deepEqual({ ...r.visibile }, { parte: 'verifica', sforzo: 'medium', cap3: 1, cap2: null, cap1: null });
  assert.deepEqual({ ...r.nascosto }, { parte: 'verifica', sforzo: 'high', cap3: null, cap2: null, cap1: 0 });
  assert.deepEqual({ ...r.irreparabile }, { parte: 'catena', sforzo: 'high', cap3: 4, cap2: 2, cap1: 1 });
});

test('lo sguardo vale per la classe a sguardo finché i «no» sono meno di due', () => {
  assert.equal(C.sguardoAncoraValido({}, 'visibile', 0), true);
  assert.equal(C.sguardoAncoraValido({}, 'visibile', 1), true);
  assert.equal(C.sguardoAncoraValido({}, 'visibile', 2), false);
  assert.equal(C.sguardoAncoraValido({}, 'nascosto', 0), false);
  assert.equal(C.sguardoAncoraValido({}, 'irreparabile', 0), false);
  assert.equal(C.sguardoAncoraValido({}, '', 0), false, 'senza classe vale il percorso di oggi');
});

test('la verifica di una classe a sguardo è quella della classe «nascosto»', () => {
  const v = C.regolaDellaVerifica({}, 'visibile');
  assert.deepEqual(v, { classe: 'visibile', classeDelGiro: 'nascosto', parte: 'verifica', caps: { cap3: 2, cap2: 1, cap1: 0 }, sforzo: 'high' });
});

test('irreparabile e i lavori senza classe: catena coi bilanci generali', () => {
  for (const classe of ['irreparabile', '', undefined, 'altro']) {
    const v = C.regolaDellaVerifica({}, classe);
    assert.equal(v.classeDelGiro, 'irreparabile');
    assert.equal(v.parte, 'catena');
    assert.equal(v.caps, null);
  }
});

test('ambito: mandato corto al primo giro della verifica, chiusura dopo una correzione; la catena sempre piena', () => {
  assert.equal(C.ambitoDellaVerifica('verifica', null), 'corto');
  assert.equal(C.ambitoDellaVerifica('verifica', 'correzione'), 'chiusura');
  assert.equal(C.ambitoDellaVerifica('catena', null), 'pieno');
  assert.equal(C.ambitoDellaVerifica('catena', 'correzione'), 'pieno');
});

test('anche «nascosto» messo allo sguardo dall\'owner, nel ripiego, verifica', () => {
  const v = C.regolaDellaVerifica({ nascosto: { parte: 'sguardo' } }, 'visibile');
  assert.equal(v.parte, 'verifica');
});
