// Cosa parte dopo la consegna, per classe di rischio (#2506): sguardo, verifica col mandato corto e chiusura, catena.
// La stessa regola la usano il server (bake del modulo) e la Gestione.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/shared/consegna.js';

const C = globalThis.SN_CONSEGNA;
const GENERALI = { cap3: 3, cap2: 1, cap1: 0 };

test('partenza: visibile allo sguardo, nascosto a una verifica con bilanci 2/1/0, irreparabile alla catena', () => {
  const r = C.regoleClassi(undefined);
  assert.deepEqual({ ...r.visibile }, { parte: 'sguardo', cap3: null, cap2: null, cap1: null });
  assert.deepEqual({ ...r.nascosto }, { parte: 'verifica', cap3: 2, cap2: 1, cap1: 0 });
  assert.deepEqual({ ...r.irreparabile }, { parte: 'catena', cap3: null, cap2: null, cap1: null });
});

test('le scelte dell\'owner valgono; una parte che non vale prende la partenza, un bilancio tolto torna a quello generale', () => {
  const r = C.regoleClassi({
    visibile: { parte: 'verifica', cap3: 1 },
    nascosto: { parte: 'boh', cap3: 99, cap2: '' },
    irreparabile: { cap3: 4, cap2: 2, cap1: 1 },
  });
  assert.deepEqual({ ...r.visibile }, { parte: 'verifica', cap3: 1, cap2: null, cap1: null });
  assert.deepEqual({ ...r.nascosto }, { parte: 'verifica', cap3: null, cap2: null, cap1: 0 });
  assert.deepEqual({ ...r.irreparabile }, { parte: 'catena', cap3: 4, cap2: 2, cap1: 1 });
});

test('lo sguardo vale per la classe a sguardo finché i «no» sono meno di due', () => {
  assert.equal(C.sguardoAncoraValido({}, 'visibile', 0), true);
  assert.equal(C.sguardoAncoraValido({}, 'visibile', 1), true);
  assert.equal(C.sguardoAncoraValido({}, 'visibile', 2), false);
  assert.equal(C.sguardoAncoraValido({}, 'nascosto', 0), false);
  assert.equal(C.sguardoAncoraValido({}, 'irreparabile', 0), false);
  assert.equal(C.sguardoAncoraValido({}, '', 0), false, 'senza classe vale il percorso di oggi');
});

test('la verifica di una classe a sguardo segue la classe «nascosto»: mandato corto, bilanci 2/1/0', () => {
  const delGiro = C.classeDelGiro({}, 'visibile');
  assert.equal(delGiro, 'nascosto');
  assert.deepEqual(C.regolaDelGiro({}, delGiro, GENERALI), { classe: 'nascosto', parte: 'verifica', caps: { cap3: 2, cap2: 1, cap1: 0 } });
});

test('irreparabile e i lavori senza classe: catena coi bilanci generali, come oggi', () => {
  for (const classe of ['irreparabile', '', undefined, 'altro']) {
    const g = C.regolaDelGiro({}, C.classeDelGiro({}, classe), GENERALI);
    assert.deepEqual(g, { classe: 'irreparabile', parte: 'catena', caps: GENERALI });
  }
});

test('un bilancio della classe tolto prende quello generale, gli altri restano', () => {
  const g = C.regolaDelGiro({ nascosto: { parte: 'verifica', cap3: null, cap2: 1, cap1: 0 } }, 'nascosto', GENERALI);
  assert.deepEqual(g.caps, { cap3: 3, cap2: 1, cap1: 0 });
});

test('ambito: mandato corto al primo giro della verifica, chiusura dopo una correzione; la catena sempre piena', () => {
  assert.equal(C.ambitoDellaVerifica('verifica', null), 'corto');
  assert.equal(C.ambitoDellaVerifica('verifica', 'correzione'), 'chiusura');
  assert.equal(C.ambitoDellaVerifica('catena', null), 'pieno');
  assert.equal(C.ambitoDellaVerifica('catena', 'correzione'), 'pieno');
});

test('una scelta in Automazioni: valida una foglia per volta; un bilancio vuoto torna a quello generale', () => {
  assert.deepEqual(C.validaSceltaClasse({ classe: 'nascosto', campo: 'parte', valore: 'catena' }), { ok: true, classe: 'nascosto', campo: 'parte', valore: 'catena' });
  assert.deepEqual(C.validaSceltaClasse({ classe: 'nascosto', campo: 'cap3', valore: '4' }), { ok: true, classe: 'nascosto', campo: 'cap3', valore: 4 });
  assert.deepEqual(C.validaSceltaClasse({ classe: 'visibile', campo: 'cap1', valore: '' }), { ok: true, classe: 'visibile', campo: 'cap1', valore: null });
  assert.equal(C.validaSceltaClasse({ classe: 'nascosto', campo: 'cap3', valore: '11' }).ok, false);
  assert.equal(C.validaSceltaClasse({ classe: 'nascosto', campo: 'cap3', valore: '1.5' }).ok, false);
  assert.equal(C.validaSceltaClasse({ classe: 'nascosto', campo: 'parte', valore: 'tutto' }).ok, false);
  assert.equal(C.validaSceltaClasse({ classe: 'altro', campo: 'parte', valore: 'catena' }).ok, false);
  assert.equal(C.validaSceltaClasse({ classe: 'nascosto', campo: 'sforzo', valore: 'high' }).ok, false, 'lo sforzo è una fase dei modelli');
  assert.equal(C.percorsoClasse('nascosto', 'cap3'), 'classiVerifica.nascosto.cap3');
});

test('anche una classe messa allo sguardo dall\'owner, quando arriva alla verifica, verifica', () => {
  assert.equal(C.regolaDelGiro({ nascosto: { parte: 'sguardo' } }, C.classeDelGiro({}, 'visibile'), GENERALI).parte, 'verifica');
});
