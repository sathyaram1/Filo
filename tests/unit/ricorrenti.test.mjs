// La cadenza dei compiti ricorrenti (#1153, SPEC-DOMANDE.md §4.1): ora italiana coi cambi d'orario, la prossima
// istanza strettamente dopo, il testo per la scheda, i campi controllati coi tetti.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'ricorrenti.js'));
const R = globalThis.SN_RICORRENTI;
const iso = (ms) => new Date(ms).toISOString();

test('la prossima istanza è in ora italiana, d’estate e d’inverno, e mai l’istante stesso', () => {
  const lun = { giorni: [1], ora: '01:00' };
  assert.equal(iso(R.prossimaIl(lun, Date.parse('2026-10-25T00:30:00Z'))), '2026-10-26T00:00:00.000Z', 'dopo il ritorno all’ora solare: +1');
  assert.equal(iso(R.prossimaIl({ giorni: [3], ora: '12:00' }, Date.parse('2026-07-01T09:59:00Z'))), '2026-07-01T10:00:00.000Z', 'ora legale: +2');
  assert.equal(iso(R.prossimaIl({ giorni: [3], ora: '12:00' }, Date.parse('2026-07-01T10:00:00Z'))), '2026-07-08T10:00:00.000Z', 'all’istante dell’istanza vale la settimana dopo');
  assert.equal(iso(R.prossimaIl({ giorni: [0, 1, 2, 3, 4, 5, 6], ora: '06:00' }, Date.parse('2026-10-25T05:30:00Z'))), '2026-10-26T05:00:00.000Z');
});

test('nell’ora che salta vale l’ora dopo, in quella che si ripete la prima', () => {
  assert.equal(iso(R.prossimaIl({ giorni: [0], ora: '02:30' }, Date.parse('2026-03-28T12:00:00Z'))), '2026-03-29T01:30:00.000Z');
  assert.equal(iso(R.prossimaIl({ giorni: [0], ora: '02:30' }, Date.parse('2026-10-24T12:00:00Z'))), '2026-10-25T00:30:00.000Z');
});

test('il sabato sera prima dell’ora legale la domenica, che dura 23 ore, non si salta', () => {
  const ogniGiorno = { giorni: [0, 1, 2, 3, 4, 5, 6], ora: '23:30' };
  assert.equal(iso(R.prossimaIl(ogniGiorno, Date.parse('2027-03-27T22:35:00Z'))), '2027-03-28T21:30:00.000Z', 'domenica 28 alle 23:30');
  assert.equal(iso(R.prossimaIl({ giorni: [0], ora: '10:00' }, Date.parse('2026-03-28T22:10:00Z'))), '2026-03-29T08:00:00.000Z', 'domenica 29, non quella dopo');
  // Il ritorno all'ora solare: la domenica di 25 ore non ne fa contare due.
  assert.equal(iso(R.prossimaIl({ giorni: [1], ora: '00:30' }, Date.parse('2026-10-24T22:40:00Z'))), '2026-10-25T23:30:00.000Z', 'lunedì 26 alle 00:30');
});

test('la cadenza si dice come la direbbe l’owner, con la domenica in fondo', () => {
  assert.equal(R.cadenzaTesto({ giorni: [6, 5, 4, 3, 2, 1, 0], ora: '06:00' }), 'ogni giorno alle 06:00');
  assert.equal(R.cadenzaTesto({ giorni: [1], ora: '01:00' }), 'il lunedì alle 01:00');
  assert.equal(R.cadenzaTesto({ giorni: [0], ora: '00:30' }), 'la domenica alle 00:30');
  assert.equal(R.cadenzaTesto({ giorni: [1, 2, 3, 4, 5], ora: '08:00' }), 'dal lunedì al venerdì alle 08:00');
  assert.equal(R.cadenzaTesto({ giorni: [0, 4, 1], ora: '09:30' }), 'lunedì, giovedì e domenica alle 09:30');
  assert.equal(R.cadenzaTesto({ giorni: [], ora: '09:30' }), '');
});

test('più ore al giorno: la prossima è la prima ancora da venire, e si scrivono come capita (#2184)', () => {
  const quattro = { giorni: [0, 1, 2, 3, 4, 5, 6], ora: '18:15, 0:15 6:15;12:15, 06:15' };
  assert.equal(R.validaCadenza(quattro).cadenza.ora, '00:15, 06:15, 12:15, 18:15');
  assert.equal(iso(R.prossimaIl(quattro, Date.parse('2026-12-22T05:15:00Z'))), '2026-12-22T11:15:00.000Z', 'all’istante delle 06:15 vale quella delle 12:15');
  assert.equal(iso(R.prossimaIl(quattro, Date.parse('2026-12-22T17:15:00Z'))), '2026-12-22T23:15:00.000Z', 'dopo l’ultima del giorno, la prima di domani');
  assert.equal(iso(R.prossimaIl({ giorni: [0], ora: '02:30, 03:00' }, Date.parse('2026-03-28T12:00:00Z'))), '2026-03-29T01:00:00.000Z', 'quando 02:30 salta alle 03:30 passa prima 03:00');
  assert.equal(R.cadenzaTesto(quattro), 'ogni giorno alle 00:15, 06:15, 12:15 e 18:15');
  assert.equal(R.cadenzaTesto({ giorni: [1], ora: '09:30 e 18:00' }), 'il lunedì alle 09:30 e 18:00');
  for (const ora of ['06:00, 25:00', '6', ', ,', '06:00-18:00']) assert.equal(R.validaCadenza({ giorni: [1], ora }).errore, 'ora_non_valida', ora);
});

test('i campi: nome e testo obbligatori, tetti rifiutati col numero, cadenza ripulita', () => {
  const base = { nome: ' Riordino ', testo: ' fai ', giorni: [1, 1, 0], ora: '01:00' };
  assert.deepEqual(R.validaCampi(base), { ok: true, campi: { nome: 'Riordino', testo: 'fai', domandaFineTurno: '', attivo: true, giorni: [0, 1], ora: '01:00', tettoUsd: null } });
  assert.equal(R.validaCampi(Object.assign({}, base, { nome: '   ' })).errore, 'nome_mancante');
  assert.equal(R.validaCampi(Object.assign({}, base, { testo: '' })).errore, 'testo_mancante');
  const lungo = R.validaCampi(Object.assign({}, base, { testo: 'x'.repeat(R.TETTI.testo + 1) }));
  assert.equal(lungo.errore, 'troppo_lungo');
  assert.match(lungo.dettaglio, /40001 caratteri, il massimo è 40000/);
  assert.equal(R.validaCampi(Object.assign({}, base, { ora: '24:00' })).errore, 'ora_non_valida');
  assert.equal(R.validaCampi(Object.assign({}, base, { giorni: [7] })).errore, 'giorni_non_validi');
  assert.equal(R.validaCampi(Object.assign({}, base, { giorni: [] })).errore, 'giorni_mancanti');
  assert.equal(R.validaCampi(Object.assign({}, base, { attivo: 'si' })).errore, 'attivo_non_valido');
  assert.equal(R.validaCampi(Object.assign({}, base, { attivo: false })).campi.attivo, false);
});

// #2303: il tetto di costo di una corsa. Vuoto è automatico, il doppio della mediana delle ultime corse.
test('il tetto scritto: dollari con la virgola o col punto, vuoto è automatico, il resto si rifiuta col numero', () => {
  const base = { nome: 'Audit', testo: 'fai', giorni: [1], ora: '01:00' };
  const tetto = (v) => R.validaCampi(Object.assign({}, base, { tettoUsd: v }));
  assert.equal(tetto('90,5').campi.tettoUsd, 90.5);
  assert.equal(tetto(' 120 ').campi.tettoUsd, 120);
  assert.equal(tetto(12.345).campi.tettoUsd, 12.35);
  for (const v of ['', '  ', null, undefined]) assert.equal(tetto(v).campi.tettoUsd, null, `«${v}» vale automatico`);
  for (const v of ['0', '-3', 'tanti', 10001, '1e9', true]) {
    const r = tetto(v);
    assert.equal(r.errore, 'tetto_non_valido', `«${v}»`);
    assert.match(r.dettaglio, /da 0,01 a 10000/);
  }
});

test('il tetto che vale: quello dell’owner, o il doppio della mediana delle ultime dieci corse, o nessuno', () => {
  // Le corse dell'audit settimanale di novembre: 45,7 (guasto), 61,7, 74.
  assert.deepEqual(R.tettoDi({ costiCorse: [45.7, 61.7, 74] }), { usd: 124, da: 'corse', mediana: 61.7, corse: 3 });
  assert.deepEqual(R.tettoDi({ costiCorse: [10, 20] }), { usd: 30, da: 'corse', mediana: 15, corse: 2 });
  assert.deepEqual(R.tettoDi({ tettoUsd: 90.5, costiCorse: [45.7, 61.7, 74] }), { usd: 90.5, da: 'owner', mediana: 61.7, corse: 3 });
  assert.deepEqual(R.tettoDi({ tettoUsd: null, costiCorse: [] }), { usd: 0, da: '', mediana: 0, corse: 0 });
  assert.deepEqual(R.tettoDi(null), { usd: 0, da: '', mediana: 0, corse: 0 });
  // Solo le ultime dieci, senza costi nulli o storti: una corsa vecchia carissima non tiene il tetto alto per sempre.
  const corse = [1000, 0, -5, 'x', ...Array.from({ length: 10 }, () => 10)];
  assert.deepEqual(R.corseValide(corse), Array.from({ length: 10 }, () => 10));
  assert.equal(R.tettoAutomatico(corse), 20);
});

test('#2303.1: il tetto automatico non scende sotto la corsa più cara delle ultime né sotto il minimo', () => {
  // Una settimana senza niente da fare non lascia un tetto da 1 $ che nessuna corsa vera passa più.
  assert.deepEqual(R.tettoDi({ costiCorse: [0.4] }), { usd: R.TETTO_COSTO.minimo, da: 'corse', mediana: 0.4, corse: 1 });
  // Settimane quiete e una pesante già finita: la pesante resta passabile.
  assert.equal(R.tettoAutomatico([0.4, 0.5, 0.4, 20, 0.6]), 20);
  assert.equal(R.tettoAutomatico([10, 10, 10, 30.2]), 31);
});

test('quando: giorno, data e ora italiana', () => {
  assert.equal(R.quandoTesto(Date.parse('2026-10-26T00:00:00Z')), 'lun 26/10 01:00');
  assert.equal(R.quandoTesto(0), '');
});
