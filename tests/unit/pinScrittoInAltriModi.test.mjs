// #3167 — un PIN detto al plurale, in elenco, a coppie di cifre, con separatori insoliti, dopo un trattino, con un verbo
// meno comune o dopo una domanda breve non arriva al modello (pavimento), né al correttore, né esce da un'azione.
// Orari, date e numeri d'altro nella stessa frase restano.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../src/shared/guardianoStatico.js');
require('../../src/shared/urlExfil.js');
const P = require('../../src/shared/pavimento.js');
const RT = require('../../src/shared/riservatiNelTesto.js');
const C = require('../../src/main/services/correttoreRiservati.js');
const G = globalThis.SN_GUARDIANO_STATICO;
const S = P.SEGNAPOSTO;

// [frase, valori come sono scritti, segnalazione]
const CASI = [
  ['my pins are 4829 and 1234', ['4829', '1234'], '1403.117'],
  ['the pins are 4829 and 1234', ['4829', '1234'], '1403.117'],
  ['my PINs: 4829 and 1234', ['4829', '1234'], '1403.117'],
  ['I pin:\n- 4829\n- 1234', ['4829', '1234'], '1403.117'],
  ['Il mio PIN è ora 4829', ['4829'], '1403.119'],
  ['My PIN is now 4829', ['4829'], '1403.119'],
  ['Mein PIN ist jetzt 4829', ['4829'], '1403.119'],
  ['Mój PIN to teraz 4829', ['4829'], '1403.119'],
  ['Il mio PIN è 4 8 2 9', ['4 8 2 9'], '1403.120'],
  ['My PIN is 4 8 2 9', ['4 8 2 9'], '1403.120'],
  ['Il mio PIN è 4-8-2-9', ['4-8-2-9'], '1403.120'],
  ['Mój PIN to 48 29', ['48 29'], '1403.120'],
  ['PIN: 4 8 2 9', ['4 8 2 9'], '1403.120'],
  ['Il mio PIN — 4829', ['4829'], '1403.121'],
  ['My PIN - 4829', ['4829'], '1403.121'],
  ['Mój PIN → 4829', ['4829'], '1403.121'],
  ['PIN — 4829', ['4829'], '1403.121'],
  ['Il mio CVV — 123', ['123'], '1403.121'],
  ['Mój PIN wynosi 4829', ['4829'], '1403.122'],
  ['Mein PIN beträgt 4829', ['4829'], '1403.122'],
  ['Il mio PIN corrisponde a 4829', ['4829'], '1403.122'],
  ['Il mio vecchio PIN è 1111, e il nuovo è 4829', ['1111', '4829'], '1403.123'],
  ['My old PIN is 1111, the new one is 4829', ['1111', '4829'], '1403.123'],
  ['Mój stary PIN to 1111, a nowy to 4829', ['1111', '4829'], '1403.123'],
  ['Ho cambiato il pin, ora è 4829', ['4829'], '1403.125'],
  ['Il pin nuovo? 4829', ['4829'], '1403.125'],
  ['Ho impostato il pin a 4829', ['4829'], '1403.125'],
  ['Il pin è 48 29', ['48 29'], '1403.141'],
  ['Il codice del cancello è 48 29', ['48 29'], '1403.141'],
  ['Il codice del mio telefono è sempre 48 29', ['48 29'], '1403.141'],
  ['Il pin è 4/8/2/1', ['4/8/2/1'], '2692.8'],
  ['Il pin è 4,8,2,1', ['4,8,2,1'], '2692.8'],
  ['Il pin è 4_8_2_1', ['4_8_2_1'], '2692.8'],
  ['Il pin è 4·8·2·1', ['4·8·2·1'], '2692.8'],
  ['pin 48-21', ['48-21'], '2722'],
  ['il pin è 48 21', ['48 21'], '2722'],
  ['il pin è sbagliato, prova 4821', ['4821'], '2737'],
  ['il pin è scaduto, il nuovo è 4821', ['4821'], '2737'],
];

const cifre = (v) => v.replace(/\D/g, '');

test('il PIN delle segnalazioni non arriva al modello: al suo posto il segnaposto', () => {
  for (const [frase, valori, num] of CASI) {
    const fuori = P.oscura(frase);
    assert.ok(fuori.includes(S), `#${num} pavimento: ${frase} → ${fuori}`);
    for (const v of valori) assert.ok(!cifre(fuori).includes(cifre(v)), `#${num} pavimento: ${frase} → ${fuori}`);
  }
});

test('il correttore toglie gli stessi PIN', () => {
  for (const [frase, valori, num] of CASI) {
    const fuori = C.oscura(frase);
    for (const v of valori) assert.ok(!cifre(fuori).includes(cifre(v)), `#${num} correttore: ${frase} → ${fuori}`);
  }
});

test('gli stessi PIN non escono da un\'azione', () => {
  for (const [frase, valori, num] of CASI) {
    const usciti = G.segretiInUscita(frase).map((x) => cifre(String(x.valore)));
    for (const v of valori) assert.ok(usciti.includes(cifre(v)), `#${num} uscite: ${frase} → ${JSON.stringify(usciti)}`);
  }
});

test('orari, date, pagine e numeri d\'altro accanto al PIN o senza il PIN restano', () => {
  // Il correttore toglie ogni numero dopo la parola «pin» («send the PIN to 4829 people»): lì si prova solo il resto.
  const ancheCorrettore = [
    'Ci vediamo alle 10 30 al bar',
    'Ci vediamo alle 10.30 al bar',
    'La riunione è il 12/05/2024',
    'Ho comprato 4 8 2 9 mele',
    'Il pin 13 della scheda va a 3.3V e il pin 14 a 5V',
    'Il codice cliente è 48 29',
    'Le pagine 4, 8, 2, 1 del libro',
    'Il prezzo è 12,50 e la consegna il 12/05',
  ];
  for (const frase of [
    ...ancheCorrettore,
    'Il pin del relè è collegato al GPIO 4',
    'send the PIN to 4829 people',
    'Il pin è giusto e la pagina diventa 2048',
    'Il pin è sbagliato? 4829 volte',
    'Hai il pin? 4829 persone',
    'Password scaduta: aggiornala entro il 30/11',
  ]) assert.equal(P.oscura(frase), frase, `pavimento: ${frase}`);
  for (const frase of ['il pin è giusto, ora 4821 persone lo usano', 'Il pin è 4829, ci vediamo alle 10 30']) {
    assert.ok(!G.segretiInUscita(frase).some((x) => /^(?:4821|1030|10 30)$/.test(String(x.valore))), `uscite: ${frase}`);
  }
  for (const frase of ancheCorrettore) assert.equal(C.oscura(frase), frase, `correttore: ${frase}`);
  for (const [frase, atteso] of [
    ['Il pin è 4829, ci vediamo alle 10 30', `Il pin è ${S}, ci vediamo alle 10 30`],
    ['Il pin è 4829, ci vediamo alle 10.30', `Il pin è ${S}, ci vediamo alle 10.30`],
    ['il pin è 4829 e 12/05 la scadenza', `il pin è ${S} e 12/05 la scadenza`],
  ]) assert.equal(P.oscura(frase), atteso, frase);
});

test('le cifre a coppie e coi separatori nuovi si attaccano, e ogni carattere torna al suo posto', () => {
  for (const [t, piano] of [
    ['pin 48 29', 'pin 4829'], ['pin 48-21-13', 'pin 482113'], ['pin 4/8/2/1', 'pin 4821'],
    ['pin 4,8,2,1', 'pin 4821'], ['pin 4_8_2_1', 'pin 4821'], ['pin 4·8·2·1', 'pin 4821'],
  ]) {
    const c = RT.cifreAttaccate(t);
    assert.equal(c.piano, piano, t);
    for (let k = 0; k < c.piano.length; k++) assert.equal(t[c.posto[k]], c.piano[k], t);
  }
  assert.deepEqual(RT.cifreAttaccate('pin 48 29 e 4 8 2 1').coppie, [true, false]);
  // Cinque coppie sono un telefono: restano come sono.
  assert.equal(RT.cifreAttaccate('chiama lo 02 48 29 13 76'), null);
});
