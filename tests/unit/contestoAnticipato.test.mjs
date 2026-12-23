// Il contesto della chat composto prima che il messaggio parta: vale solo se all'invio è ancora lo stesso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/chatArchive.js');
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

test('quello che intanto è cambiato va col messaggio, e il testo pronto resta buono', () => {
  const pronto = CF.anticipa({ sezioni: sezioni('80%'), ora: ORA });
  const f = CF.fotografa({ sezioni: sezioni('79%'), ora: ORA + MIN });
  assert.equal(f.testo, pronto);
  assert.match(f.cambiate, /Batteria 79%/);
  assert.equal(CF.fotografa({ sezioni: sezioni('79%'), ora: ORA + 2 * MIN }).cambiate, '', 'detto una volta sola');
});

test('quello che un\'aggiunta non sa dire, o un turno che non può portarla, ricompone il contesto di adesso', () => {
  const nascosta = (ris) => [...sezioni(), { chiave: 'STATO:SCHEDE', testo: ris ? 'SCHEDE\nuna riservata' : 'SCHEDE\nLa mia banca', stato: true, riservate: ris ? { visibili: [], nascosti: ['u'] } : { visibili: ['u'], nascosti: [] } }];
  const pronto = CF.anticipa({ sezioni: nascosta(false), ora: ORA });
  const f = CF.fotografa({ sezioni: nascosta(true), ora: ORA + MIN });
  assert.notEqual(f.testo, pronto);
  assert.doesNotMatch(f.testo + f.cambiate, /banca/, 'una scheda diventata riservata non resta nel testo pronto');
  CF.azzeraAncore();
  CF.anticipa({ sezioni: sezioni('80%'), ora: ORA });
  const interno = CF.fotografa({ sezioni: sezioni('79%'), ora: ORA + MIN, segna: false });
  assert.match(interno.testo, /79%/);
  assert.equal(interno.cambiate, '');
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

test('una riga di memoria cancellata per sempre non parte col testo preparato prima, nemmeno se la preparazione era a metà', () => {
  const memoria = (righe) => [...sezioni(), { chiave: 'PROFILO', testo: `═══ PROFILO ═══\n${righe.join('\n')}` }];
  const prima = memoria(['Si chiama Marta', 'È vegetariano']);
  const dopo = memoria(['Si chiama Marta']);
  const manda = (sez, min) => { const f = CF.fotografa({ sezioni: sez, ora: ORA + min * MIN }); return f.testo + f.cambiate; };

  CF.anticipa({ sezioni: prima, ora: ORA });
  CF.dimenticaRicordi(['È vegetariano']);
  assert.doesNotMatch(manda(dopo, 1), /vegetariano/, 'preparato prima della cancellazione');

  CF.azzeraAncore();
  CF.anticipa({ sezioni: prima, ora: ORA });
  assert.doesNotMatch(manda(dopo, 1), /vegetariano/, 'preparato con la memoria letta prima, finito dopo');

  CF.azzeraAncore();
  const pronto = CF.anticipa({ sezioni: prima, ora: ORA });
  assert.equal(manda(prima, 1), pronto, 'fatta ricordare di nuovo, il testo preparato vale');
});
