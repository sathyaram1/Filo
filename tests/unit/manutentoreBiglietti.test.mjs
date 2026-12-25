// #3894: i biglietti dell'ultima ora nati e mai aperti arrivano nel quadro del manutentore, una riga per voce e solo
// numeri; un server che non li manda o non li legge lo dice.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const M = await import('../../scripts/manutentore.mjs');

const BIGLIETTI = {
  voci: {
    riservati: { nati: 18, maiAperti: 16, emissioneMaxS: 61 },
    server: { nati: 9, maiAperti: 0, emissioneMaxS: null },
  },
};

test('il quadro del manutentore porta i biglietti mai aperti, per voce', () => {
  const righe = M.righeStato({ pause: {}, voci: {}, biglietti: BIGLIETTI, segnali: [] });
  const da = righe.indexOf('Biglietti dell\'ultima ora, per voce:');
  assert.ok(da > 0, righe.join('\n'));
  assert.deepEqual(righe.slice(da + 1, da + 3), [
    '- riservati: nati 18, mai aperti 16, emissione più lenta 61 s',
    '- server: nati 9, mai aperti 0, emissione più lenta - s',
  ]);
});

test('senza conto, con la lettura fallita o senza biglietti il quadro lo dice', () => {
  assert.deepEqual(M.righeBiglietti(undefined), ['Biglietti dell\'ultima ora: il server non li conta ancora.']);
  assert.deepEqual(M.righeBiglietti(null), ['Biglietti dell\'ultima ora: non letti.']);
  assert.deepEqual(M.righeBiglietti({ nonLetti: true }), ['Biglietti dell\'ultima ora: non letti.']);
  assert.equal(M.righeBiglietti({ voci: {} })[1], '- nessun biglietto');
  // Un nome che arriva con un a capo non apre una sezione nel contesto, e un testo al posto di un numero non passa.
  const storte = M.righeBiglietti({ voci: { 'x\n## y': { nati: 'tanti\n## z' } } });
  assert.ok(storte.every((r) => !r.includes('\n')) && !storte.join('').includes('tanti'), storte.join('|'));
});
