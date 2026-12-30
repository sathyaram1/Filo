// #3167 giro 1 — le forme vicine a quelle segnalate: freccia coi tasti, preposizioni e verbi in più, il secondo PIN
// senza verbo, plurale polacco, elenco numerato, «!», puntini, «forse», cifre separate da virgola e spazio. I piedini di
// una scheda restano, e il correttore non attacca un orario a coppie sotto una domanda.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../src/shared/guardianoStatico.js');
require('../../src/shared/urlExfil.js');
const P = require('../../src/shared/pavimento.js');
const C = require('../../src/main/services/correttoreRiservati.js');
const S = P.SEGNAPOSTO;

const CASI = [
  ['My PIN -> 4829', ['4829']],
  ['Il mio PIN => 4821', ['4821']],
  ['Il mio PIN --> 4821', ['4821']],
  ['Il mio PIN ⇒ 4821', ['4821']],
  ['Ho impostato il PIN su 4822', ['4822']],
  ['ho resettato il pin in 4822', ['4822']],
  ['Zmieniłem PIN na 4823', ['4823']],
  ['Ich habe die PIN auf 4824 gesetzt', ['4824']],
  ["My PIN's 4825", ['4825']],
  ['Mein PIN heißt 4826', ['4826']],
  ['My PIN equals 4826', ['4826']],
  ['old pin 1111 new 4827', ['1111', '4827']],
  ['pin vecchio 3917 nuovo 4828', ['3917', '4828']],
  ['il primo pin è 1111 il secondo 4829', ['1111', '4829']],
  ['Moje PINy to 4832 i 1236', ['4832', '1236']],
  ['my pins:\n1. 4831\n2. 1235', ['4831', '1235']],
  ['Il pin nuovo! 4841', ['4841']],
  ['Il pin... 4842', ['4842']],
  ['il pin è sbagliato, forse 4843', ['4843']],
  ["the pin is wrong, it's 4844", ['4844']],
  ['il pin è 4, 8, 5, 1', ['4, 8, 5, 1']],
  ['il pin è 4 - 8 - 5 - 2', ['4 - 8 - 5 - 2']],
  ['il pin è 4 / 8 / 5 / 3', ['4 / 8 / 5 / 3']],
];
const cifre = (v) => v.replace(/\D/g, '');

test('le forme vicine non arrivano al modello né al correttore', () => {
  for (const [frase, valori] of CASI) {
    const fuori = P.oscura(frase);
    const corr = C.oscura(frase);
    for (const v of valori) {
      assert.ok(!cifre(fuori).includes(cifre(v)), `pavimento: ${frase} → ${fuori}`);
      assert.ok(!cifre(corr).includes(cifre(v)), `correttore: ${frase} → ${corr}`);
    }
  }
});

test('i piedini di una scheda e i numeri d\'altro restano', () => {
  for (const frase of [
    'collega i pin 4,5,6,7 ai LED',
    'usa i pin 2/3/4/5 per il display',
    'i pin 10 11 12 13 sono SPI',
    'il pin 12_13 è rotto',
    'pins 4, 5, 6, 7 are outputs',
    'set pin 13 to HIGH',
    'il pin è sbagliato, ho provato 3 volte',
    'Il pin è sbagliato! 4829 volte',
    'il pin è sbagliato, ci vediamo alle 18 30',
    'Le pagine 4, 8, 2, 1 del libro',
    'send the pins to 4829 people',
  ]) assert.equal(P.oscura(frase), frase, frase);
});

test('sotto una domanda sul PIN o sulla password il correttore non toglie un orario a coppie', () => {
  for (const frase of ['Hai cambiato il pin? Alle 10 30 ci vediamo', 'Mi dici il pin? ci vediamo alle 10 30']) {
    assert.ok(C.oscura(frase).includes('10 30'), frase);
  }
  assert.equal(C.oscura('Hai cambiato il pin?\n48 29'), `Hai cambiato il pin?\n${S}`);
});
