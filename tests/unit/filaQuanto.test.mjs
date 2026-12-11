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
});
