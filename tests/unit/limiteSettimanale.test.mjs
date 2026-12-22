// Il limite della settimana (#3148), src/shared/limiteSettimanale.js: azzeramento il lunedì 00:00 UTC, percentuale da
// GET /api/v1/key (trattino se non si sa), stato, modalità leggera da soglia o freno comune, e le frasi col giorno vero.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

process.env.TZ = 'Europe/Rome';
const require = createRequire(import.meta.url);
require('../../src/shared/limiteSettimanale.js');
require('../../src/shared/wallet.js');
require('../../src/shared/chatErrors.js');
const L = globalThis.SN_LIMITE_SETTIMANALE;
const W = globalThis.SN_WALLET;

const MAR = Date.parse('2026-12-15T10:00:00Z'); // martedì
const LUN = Date.parse('2026-12-21T00:00:00Z');
const chiave = (limit, resto) => ({ data: { limit, limit_remaining: resto, limit_reset: 'weekly', usage: 3 } });

test('azzeramento: il lunedì 00:00 UTC dopo adesso, e a lunedì 00:00 esatto quello della settimana dopo', () => {
  assert.equal(L.prossimoAzzeramento(MAR), LUN);
  assert.equal(L.prossimoAzzeramento(Date.parse('2026-12-20T23:59:59Z')), LUN);
  assert.equal(L.prossimoAzzeramento(LUN), LUN + 7 * 86400000);
  assert.equal(L.inizioSettimana(MAR), LUN - 7 * 86400000);
});

test('percentuale: da limit e limit_remaining; senza tetto o senza dati è un trattino, mai zero', () => {
  assert.equal(L.percentuale(chiave(10, 8)), 20);
  assert.equal(L.percentuale(chiave(10, 0.8)), 92);
  assert.equal(L.percentuale(chiave(10, -1)), 100);
  assert.equal(L.percentuale({ data: { limit: 10, limit_reset: 'weekly', usage_weekly: 5 } }), 50);
  assert.equal(L.percentuale({ data: { limit: null, limit_remaining: null } }), null);
  assert.equal(L.percentuale(null), null);
  assert.equal(L.testoPercentuale(null), '–');
  assert.equal(L.testoPercentuale(99.6), '99%');
  assert.equal(L.calcola({ chiave: { data: { limit: 11, limit_remaining: 8.8 } } }).testoPercentuale, '20%', '11 − 8,8 in virgola mobile resta 20%');
  assert.equal(L.calcola({ ora: MAR }).testoPercentuale, '–');
});

test('stato: normale, leggera dalla soglia del server (90 di serie), limite a 100, sconosciuto senza lettura', () => {
  assert.equal(L.calcola({ chiave: chiave(10, 8), ora: MAR }).stato, 'normale');
  const s92 = L.calcola({ chiave: chiave(10, 0.8), ora: MAR });
  assert.equal(s92.stato, 'leggera');
  assert.deepEqual(s92.leggera, { accesa: true, perche: 'soglia', fino: LUN });
  assert.equal(L.calcola({ chiave: chiave(10, 0.8), server: { sogliaLeggera: 95 }, ora: MAR }).stato, 'normale');
  assert.equal(L.calcola({ chiave: chiave(10, 0), ora: MAR }).stato, 'limite');
  assert.equal(L.calcola({ ora: MAR }).stato, 'sconosciuto');
  assert.equal(L.calcola({ ora: MAR, inAttesa: true }).stato, 'attesa');
});

test('freno comune: leggera anche al 10%, fino a quando dice il server; spento o scaduto non conta', () => {
  const fino = '2027-01-13T00:00:00Z';
  const s = L.calcola({ chiave: chiave(10, 9), server: { frenoComune: { acceso: true, fino } }, ora: MAR });
  assert.equal(s.stato, 'leggera');
  assert.deepEqual(s.leggera, { accesa: true, perche: 'freno', fino: Date.parse(fino) });
  assert.equal(L.calcola({ chiave: chiave(10, 9), server: { frenoComune: { acceso: false, fino: null } }, ora: MAR }).leggera.accesa, false);
  assert.equal(L.calcola({ chiave: chiave(10, 9), server: { frenoComune: { acceso: true, fino: '2026-12-01T00:00:00Z' } }, ora: MAR }).leggera.accesa, false);
});

test('con la chiave propria la modalità leggera non si applica', () => {
  const s = L.calcola({ chiave: chiave(10, 0.8), ora: MAR, chiavePropria: true });
  assert.equal(s.leggera.accesa, false);
  assert.equal(s.stato, 'normale');
  assert.equal(s.percentuale, 92);
});

test('dopo l\'azzeramento niente resta bloccato: la lettura e il 402 della settimana prima non contano', () => {
  const lettaIl = MAR;
  const dopo = LUN + 60 * 1000;
  assert.equal(L.calcola({ chiave: chiave(10, 0), lettaIl, ora: MAR }).stato, 'limite');
  const s = L.calcola({ chiave: chiave(10, 0), lettaIl, limiteVisto: MAR, ora: dopo });
  assert.equal(s.stato, 'sconosciuto');
  assert.equal(s.limite, false);
  assert.equal(s.leggera.accesa, false);
  // Un 402 senza lettura vale fino al lunedì.
  assert.equal(L.calcola({ limiteVisto: MAR, ora: MAR + 1000 }).stato, 'limite');
  assert.equal(L.calcola({ limiteVisto: MAR, ora: dopo }).stato, 'sconosciuto');
  // Una lettura dopo il 402 vince (un limite personale alzato nel frattempo).
  assert.equal(L.calcola({ chiave: chiave(20, 15), lettaIl: MAR + 5000, limiteVisto: MAR, ora: MAR + 6000 }).stato, 'normale');
});

test('frasi: il giorno vero dell\'azzeramento, anche la domenica sera; la strada della chiave propria', () => {
  assert.equal(L.fraseLimite({ ora: MAR }), 'hai raggiunto il limite di questa settimana. Si riparte lunedì. Intanto puoi usare una tua chiave OpenRouter.');
  assert.match(L.fraseLimite({ ora: Date.parse('2026-12-20T21:00:00Z') }), /Si riparte lunedì\./);
  assert.equal(L.fraseLeggera({ fino: LUN, ora: MAR }), 'Fino a lunedì rispondo con un modello più leggero.');
  assert.match(L.fraseLeggera({ fino: Date.parse('2027-01-13T00:00:00Z'), ora: MAR }), /^Fino a mercoledì 13 gennaio rispondo/);
  assert.equal(L.fraseLeggera({ fino: null, ora: MAR }), 'Per un po’ rispondo con un modello più leggero.');
});

test('a ovest di Greenwich lunedì 00:00 UTC è domenica sera: la frase dice l\'ora o il giorno di chi legge', () => {
  const prima = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    assert.match(L.fraseLimite({ ora: MAR }), /Si riparte domenica\./);
    assert.match(L.fraseLimite({ ora: Date.parse('2026-12-20T15:00:00Z') }), /Si riparte alle 19:00\./);
  } finally { process.env.TZ = prima; }
});

test('il 402 diventa ovunque la frase del limite: mai «crediti finiti»', () => {
  const p = W.tettoRaggiuntoMessage({ ora: MAR });
  assert.match(p, /^hai raggiunto il limite di questa settimana\. Si riparte lunedì\./);
  assert.doesNotMatch(p, /credit/i);
  assert.match(W.tettoRaggiuntoMessage({ fallbackFailed: true, ora: MAR }), /limite di questa settimana: si riparte lunedì/);
  assert.match(W.tettoRaggiuntoMessage({ usingOwnKey: true, hasWallet: false }), /la tua chiave OpenRouter non ha più credito/);
  const e = new Error('OpenRouter 402: no');
  e.status = 402; e.provider = 'openrouter'; e.keySource = 'personal';
  const frase = globalThis.SN_CHAT_ERRORS.friendly(e);
  assert.match(frase, /hai raggiunto il limite di questa settimana/);
  assert.doesNotMatch(frase, /crediti/);
});
