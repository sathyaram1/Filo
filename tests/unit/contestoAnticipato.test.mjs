// Il contesto della chat composto prima che il messaggio parta: vale solo se all'invio è ancora lo stesso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
const CF = require('../../src/main/services/contestoFilo.js');

const ORA = new Date(2026, 11, 22, 15, 0).getTime();
const MIN = 60_000;
const sezioni = (batteria = '80%', stato = true) => [
  { chiave: 'COMPUTER', testo: '═══ IL COMPUTER ═══\nGira su Linux.' },
  { chiave: 'STATO:SISTEMA', testo: `SISTEMA\nBatteria ${batteria}`, stato },
];
const foto = (x) => CF.fotografa({ sezioni: sezioni(), ...x }).testo;
test.beforeEach(() => CF.azzeraAncore());

test('il messaggio prende il testo già composto quando non è cambiato niente, una volta sola', () => {
  const pronto = CF.anticipa({ sezioni: sezioni(), ora: ORA });
  assert.equal(CF.anticipa({ sezioni: sezioni(), ora: ORA + MIN }), pronto, 'preparato di nuovo resta quello');
  assert.equal(foto({ ora: ORA + 2 * MIN }), pronto);
  CF.riparti();
  assert.notEqual(foto({ ora: ORA + 3 * MIN }), pronto, 'la fotografia dopo si ricompone');
});

test('basta una parola diversa, e il messaggio porta il contesto di adesso', () => {
  const pronto = CF.anticipa({ sezioni: sezioni('80%'), ora: ORA });
  const t = foto({ sezioni: sezioni('79%'), ora: ORA + MIN });
  assert.notEqual(t, pronto);
  assert.match(t, /Batteria 79%/);
  assert.doesNotMatch(t, /80%/);
});

test('vecchio di oltre dieci minuti o di un altro giorno non vale; incognito e intervista non lo vedono', () => {
  for (const x of [{ ora: ORA + 11 * MIN }, { ora: ORA + MIN, incognito: true }, { ora: ORA + MIN, soloQuesta: true }]) {
    CF.azzeraAncore();
    const pronto = CF.anticipa({ sezioni: sezioni(), ora: ORA });
    assert.notEqual(foto(x), pronto, JSON.stringify(x));
  }
  const notte = new Date(2026, 11, 22, 23, 58).getTime();
  const pronto = CF.anticipa({ sezioni: sezioni(), ora: notte });
  assert.notEqual(foto({ ora: notte + 4 * MIN }), pronto);
});

test('preparare non conta come un messaggio: la compattazione da fermo guarda ancora l’ultimo vero', () => {
  CF.anticipa({ sezioni: sezioni(), ora: ORA });
  assert.equal(CF.ultimaFotografia(), null);
});

test('cancellate le chat, il testo preparato se ne va', () => {
  const pronto = CF.anticipa({ sezioni: sezioni(), ora: ORA });
  CF.dimentica();
  assert.notEqual(foto({ ora: ORA + MIN }), pronto);
});
