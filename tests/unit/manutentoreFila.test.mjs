// La fila nello stato del manutentore (#3033): una riga per ogni lavoro in fila non partito, col perché del server.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { righeFila } from '../../scripts/lib/fila-stato.mjs';
import { righeStato } from '../../scripts/manutentore.mjs';

const fila = {
  accesa: true, tetto: 200, inFila: 3, emergenze: 1, posti: 0,
  lavori: [
    { numero: '90', priorita: 3, partito: true },
    { numero: '100', priorita: 2, parte: true },
    { numero: '101', priorita: 2, filaDal: '2026-12-02T10:11:12.000Z', perche: 'file occupati da #90 (src/a.js)', prenota: true },
    { numero: '102', priorita: 2, perche: 'posti finiti' },
  ],
};

test('per ogni lavoro in fila non partito, il perché; chi parte in una riga; i partiti no', () => {
  assert.deepEqual(righeFila(fila), [
    'Fila accesa: 3 lavori a 2 su un tetto di 200, 1 a 3, posti liberi 0.',
    '- partono: #100',
    '- #101 (2, in fila dal 2026-12-02T10:11): file occupati da #90 (src/a.js); prenota i suoi file',
    '- #102 (2): posti finiti',
  ]);
});

test('spenta e non chiesta niente, illeggibile lo dice, un numero ignoto è un trattino', () => {
  assert.deepEqual(righeFila(undefined), []);
  assert.deepEqual(righeFila({ errore: 'timeout' }), ['Fila: non si legge adesso (timeout).']);
  assert.equal(righeFila({ accesa: false, lavori: [] })[0], 'Fila spenta (anteprima): - lavori a 2 su un tetto di -, - a 3, posti liberi -.');
});

test('con la fila accesa lo stato non mostra più il perché dell’ordine scritto a mano', () => {
  const st = { ordine: ['5'], attese: { atMs: 1, voci: [{ numero: '5', motivo: 'vecchio' }] }, fila };
  const righe = righeStato(st).join('\n');
  assert.match(righe, /Fila accesa/);
  assert.doesNotMatch(righe, /Perché non partono/);
  assert.match(righeStato(Object.assign({}, st, { fila: undefined })).join('\n'), /Perché non partono/);
});
