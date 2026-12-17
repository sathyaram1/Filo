// #3368: i tempi d'avvio della settimana per routine arrivano nel quadro del manutentore, contro la soglia della nata
// morta, una riga per routine e solo numeri; un server che non li manda o non li legge lo dice.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const M = await import('../../scripts/manutentore.mjs');

const AVVII = {
  giorni: 7, sogliaMin: 20,
  voci: {
    A: { accese: 40, arrivate: 38, mediana: 4.5, massimo: 9, oltreSoglia: 0 },
    riservati: { accese: 12, arrivate: 10, mediana: 8, massimo: 23.4, oltreSoglia: 1 },
    serverB: { accese: 2, arrivate: 0, mediana: null, massimo: null, oltreSoglia: 0 },
  },
};

test('il quadro del manutentore porta i tempi d\'avvio per routine sotto le pause', () => {
  const righe = M.righeStato({ pause: {}, voci: {}, avvii: AVVII, segnali: [] });
  const da = righe.indexOf('Tempi d\'avvio negli ultimi 7 giorni, dall\'accensione alla prima richiesta del biglietto (soglia della nata morta 20 min):');
  assert.ok(da > righe.indexOf('Pause in corso (0):'), righe.join('\n'));
  assert.deepEqual(righe.slice(da + 1, da + 4), [
    '- A: accese 40, arrivate 38, mediana 4.5 min, massimo 9 min, oltre la soglia 0',
    '- riservati: accese 12, arrivate 10, mediana 8 min, massimo 23.4 min, oltre la soglia 1',
    '- serverB: accese 2, arrivate 0, mediana - min, massimo - min, oltre la soglia 0'.replace(/- min/g, '-'),
  ]);
});

test('senza misura, con la lettura fallita o senza accensioni il quadro lo dice', () => {
  assert.deepEqual(M.righeAvvii(undefined), ['Tempi d\'avvio: il server non li misura ancora.']);
  assert.deepEqual(M.righeAvvii(null), ['Tempi d\'avvio: non letti.']);
  assert.deepEqual(M.righeAvvii({ errore: 'quota\nesaurita' }), ['Tempi d\'avvio: non letti (quota esaurita).']);
  assert.equal(M.righeAvvii({ giorni: 7, sogliaMin: 20, voci: {} })[1], '- nessuna accensione registrata');
  // Un nome che arriva con un a capo non apre una sezione nel contesto.
  assert.ok(M.righeAvvii({ giorni: 7, sogliaMin: 20, voci: { 'x\n## y': { accese: 1 } } }).every((r) => !r.includes('\n')));
});
