// Cosa parte dopo la consegna, per classe di rischio (#2506): verifica col mandato corto e chiusura, o catena.
// La stessa regola la usano il server (bake del modulo) e la Gestione.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/shared/consegna.js';

const C = globalThis.SN_CONSEGNA;
const GENERALI = { cap3: 3, cap2: 1, cap1: 0 };

test('partenza: visibile e nascosto a una verifica con bilanci 2/1/0, irreparabile alla catena', () => {
  const r = C.regoleClassi(undefined);
  assert.deepEqual({ ...r.visibile }, { parte: 'verifica', cap3: 2, cap2: 1, cap1: 0 });
  assert.deepEqual({ ...r.nascosto }, { parte: 'verifica', cap3: 2, cap2: 1, cap1: 0 });
  assert.deepEqual({ ...r.irreparabile }, { parte: 'catena', cap3: null, cap2: null, cap1: null });
});

test('le scelte dell\'owner valgono; una parte che non vale prende la partenza, un bilancio tolto torna a quello generale', () => {
  const r = C.regoleClassi({
    visibile: { parte: 'catena', cap3: 1 },
    nascosto: { parte: 'boh', cap3: 99, cap2: '' },
    irreparabile: { cap3: 4, cap2: 2, cap1: 1 },
  });
  assert.deepEqual({ ...r.visibile }, { parte: 'catena', cap3: 1, cap2: 1, cap1: 0 });
  assert.deepEqual({ ...r.nascosto }, { parte: 'verifica', cap3: null, cap2: null, cap1: 0 });
  assert.deepEqual({ ...r.irreparabile }, { parte: 'catena', cap3: 4, cap2: 2, cap1: 1 });
});

// Lo sguardo è spento (#2506, bocciatura del controllo di sicurezza): il suo esito lo registrava chi lavora.
test('lo sguardo non è una parte: non si sceglie, e uno scritto nella config vale la partenza della classe', () => {
  assert.deepEqual([...C.PARTI], ['verifica', 'catena']);
  assert.equal(C.validaSceltaClasse({ classe: 'visibile', campo: 'parte', valore: 'sguardo' }).ok, false);
  const r = C.regoleClassi({ visibile: { parte: 'sguardo' }, irreparabile: { parte: 'sguardo' } });
  assert.equal(r.visibile.parte, 'verifica');
  assert.equal(r.irreparabile.parte, 'catena');
  assert.equal(C.regolaDelGiro({ visibile: { parte: 'sguardo' } }, 'visibile', GENERALI).parte, 'verifica');
  for (const nome of ['sguardoAncoraValido', 'classeDelGiro', 'SGUARDI_NO', 'SGUARDO_SCHERMATE_MAX']) assert.equal(C[nome], undefined, nome);
});

test('visibile: una verifica col mandato corto, bilanci 2/1/0', () => {
  assert.deepEqual(C.regolaDelGiro({}, 'visibile', GENERALI), { classe: 'visibile', parte: 'verifica', caps: { cap3: 2, cap2: 1, cap1: 0 } });
  assert.equal(C.ambitoDellaVerifica(C.regolaDelGiro({}, 'visibile', GENERALI).parte, null), 'corto');
});

test('irreparabile e i lavori senza classe: catena coi bilanci generali, come oggi', () => {
  for (const classe of ['irreparabile', '', undefined, 'altro']) {
    const g = C.regolaDelGiro({}, classe, GENERALI);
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

test('una verifica sola: visibile e nascosto con la parte «verifica»; mai un irreparabile né un lavoro senza classe (#4245)', () => {
  const sola = (regole, classe) => C.unaVerificaSola(C.regolaDelGiro(regole, classe, GENERALI));
  assert.deepEqual(['visibile', 'nascosto', 'irreparabile', '', undefined].map((c) => sola({}, c)), [true, true, false, false, false]);
  assert.equal(sola({ nascosto: { parte: 'catena' } }, 'nascosto'), false, 'l\'owner ha scelto la catena');
  assert.equal(sola({ irreparabile: { parte: 'verifica' } }, 'irreparabile'), false);
  assert.equal(C.unaVerificaSola(null), false);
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
