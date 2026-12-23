// Quanto manca in parole (SPEC-FILA § 2.10, #3034): lo stesso testo per Gestione e per manutentore.mjs, un numero che
// non si sa è un trattino, e la risposta del server entra in pagina solo con la forma attesa.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/shared/filaQuanto.js';

const Q = globalThis.SN_FILA_QUANTO;

test('in fila: davanti e giorni; senza fusioni i giorni sono un trattino, non uno zero', () => {
  assert.equal(Q.testoVoce({ posto: 2, davanti: 3, giorni: 1.5 }), 'in fila (2): 3 davanti, circa 1,5 giorni');
  assert.equal(Q.testoVoce({ posto: 2, davanti: 0, giorni: 0 }), 'in fila (2): 0 davanti, circa 0 giorni');
  assert.equal(Q.testoVoce({ posto: 3, davanti: 4 }), 'in fila (3): 4 davanti, giorni -');
  assert.equal(Q.testoVoce({ posto: 2 }), 'in fila (2): posto non stimato');
});

test('fuori dalla fila: da giudicare coi letti prima, fermo col motivo, catalogo', () => {
  assert.equal(Q.testoVoce({ posto: 1, motivo: 'da_giudicare', lettiPrima: 12 }), 'a 1, da giudicare: 12 letti prima di lui');
  assert.equal(Q.testoVoce({ posto: 1 }), 'a 1, da giudicare: - letti prima di lui');
  // Quante volte il giro di lettura l'ha rimandato (SPEC-FILA § 3.4, #3042): zero non si scrive.
  assert.equal(Q.testoVoce({ posto: 1, motivo: 'da_giudicare', lettiPrima: 3, rimandi: 2 }), 'a 1, da giudicare: 3 letti prima di lui, rimandato 2 volte');
  assert.equal(Q.testoVoce({ posto: 1, motivo: 'da_giudicare', lettiPrima: 3, rimandi: 1 }), 'a 1, da giudicare: 3 letti prima di lui, rimandato 1 volta');
  assert.equal(Q.testoVoce({ posto: 1, motivo: 'da_giudicare', lettiPrima: 3, rimandi: 0 }), 'a 1, da giudicare: 3 letti prima di lui');
  assert.equal(Q.testoVoce({ posto: 1, motivo: 'fermo', su: 'domanda  D-12' }), 'a 1, fermo: domanda D-12');
  assert.equal(Q.testoVoce({ posto: 0 }), 'a 0, nel catalogo: non si legge a giro');
  assert.equal(Q.testoVoce(undefined), '');
  assert.equal(Q.testoVoce({ posto: 7 }), '');
});

test('la risposta del server si riduce alla forma attesa: id, posto, numeri, motivo corto', () => {
  const r = Q.rispostaPulita({
    ok: true, accesa: true,
    voci: {
      buono: { numero: '701', posto: 2, davanti: 3, giorni: 1.5, extra: '<img onerror=x>' },
      'id con spazi': { posto: 2 },
      storto: { posto: 9 },
      negativo: { numero: '7', posto: 2, davanti: -1, giorni: -2 },
      lungo: { numero: '8', posto: 1, motivo: 'fermo', su: 'x'.repeat(500) },
      motivo: { numero: '9', posto: 1, motivo: 'qualunque' },
    },
  });
  assert.deepEqual(Object.keys(r.voci).sort(), ['buono', 'lungo', 'motivo', 'negativo']);
  assert.deepEqual(r.voci.buono, { numero: '701', posto: 2, davanti: 3, giorni: 1.5 });
  assert.deepEqual(r.voci.negativo, { numero: '7', posto: 2 });
  assert.equal(r.voci.lungo.su.length, 200);
  assert.deepEqual(r.voci.motivo, { numero: '9', posto: 1 });
  assert.deepEqual(Q.rispostaPulita({ ok: true, accesa: false }), { accesa: false, voci: {} });
  assert.deepEqual(Q.rispostaPulita(null), { accesa: false, voci: {} });
  assert.equal(Q.rispostaPulita({ accesa: true, voci: { a: { posto: 1, rimandi: 2 } } }).voci.a.rimandi, 2);
});

test('il posto nella fila delle fusioni passa anche a fila dei lavori spenta, solo nella forma attesa (#3746)', () => {
  const fusioni = { quanti: 3, posti: { a: 1, b: 3, c: 4, d: '2', 'id con spazi': 2, e: 0 }, extra: 'x' };
  const buone = { quanti: 3, posti: { a: 1, b: 3 } };
  assert.deepEqual(Q.rispostaPulita({ ok: true, accesa: false, fusioni }), { accesa: false, voci: {}, fusioni: buone });
  assert.deepEqual(Q.rispostaPulita({ ok: true, accesa: true, voci: {}, fusioni }).fusioni, buone);
  for (const storta of [undefined, null, 'x', { quanti: 3 }, { quanti: '3', posti: {} }]) assert.ok(!('fusioni' in Q.rispostaPulita({ accesa: true, fusioni: storta })));
  assert.equal(Q.testoFusione(buone, 'b'), '3° su 3');
  assert.equal(Q.testoFusione(buone, 'z'), '');
  assert.equal(Q.testoFusione(buone, 'constructor'), '');
  assert.equal(Q.testoFusione(null, 'a'), '');
});

test('lo stato della fila per Gestione: perché non parte per numero, lunghezza in giorni, incagliati (#3114)', () => {
  const s = Q.statoPulito({
    accesa: true, tetto: 200, inFila: 3, emergenze: 1, fusioniAlGiorno: 2,
    lavori: [
      { numero: '10', priorita: 3, davanti: 0, giorni: 0, partito: true },
      { numero: '11', priorita: 2, davanti: 1, giorni: 0.5, parte: true },
      { numero: '#12', priorita: 2, davanti: 2, giorni: 1, perche: 'file occupati da #10\n(src/x.js)' },
      { numero: '<b>', perche: 'x' },
      { numero: '13', priorita: 2, davanti: 3, giorni: 1.5, perche: 'posti finiti' },
    ],
    incagliati: [{ numero: '10', ore: 15, dietro: ['12', 'no!'] }, { numero: '' }],
  });
  assert.deepEqual(s.lavori, { 10: { partito: true }, 11: { parte: true }, 12: { perche: 'file occupati da #10 (src/x.js)' }, 13: { perche: 'posti finiti' } });
  assert.equal(s.giorni, 1.5);
  assert.deepEqual(s.incagliati, [{ numero: '10', ore: 15, dietro: ['12'] }]);
  assert.deepEqual([s.tetto, s.inFila, s.emergenze], [200, 3, 1]);
  // Senza fusioni i giorni non si sanno: null, che in pagina è un trattino.
  assert.equal(Q.statoPulito({ lavori: [{ numero: '1', davanti: 0 }] }).giorni, null);
  assert.equal(Q.statoPulito({ errore: 'boom' }), null);
  assert.equal(Q.statoPulito(undefined), null);
});

test('#3476: il motivo di un incagliato arriva a Gestione su una riga sola; un valore storto si toglie', () => {
  const s = Q.statoPulito({ incagliati: [
    { numero: '794', ore: 1609, dietro: ['3100'], perche: 'aspetta una fusione\ndel server che non c’è' },
    { numero: '795', ore: 20, dietro: [], perche: { x: 1 } },
  ] });
  assert.deepEqual(s.incagliati, [
    { numero: '794', ore: 1609, dietro: ['3100'], perche: 'aspetta una fusione del server che non c’è' },
    { numero: '795', ore: 20, dietro: [] },
  ]);
});
