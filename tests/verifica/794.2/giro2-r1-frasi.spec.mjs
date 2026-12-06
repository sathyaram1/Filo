// Giro 2 di #794.2: le frasi che la sentinella deve prendere, scritte in altre forme. Le frasi stanno nel file accanto.
import { test, expect } from '@playwright/test';
import { FRASI_DA_PRENDERE, FRASI_PRESE_SU_MAIN } from './giro2-frasi.mjs';

const svela = async () => (await import(new URL('../../helpers/formule-vietate.mjs', import.meta.url).href)).svela;

test('r1 la sentinella delle frasi prende il participio, i verbi e le persone non ancora in elenco', async () => {
  const s = await svela();
  expect(FRASI_DA_PRENDERE.filter((f) => !s(f).length)).toEqual([]);
});

test('r1 la sentinella delle frasi prende ancora quello che prendeva su main', async () => {
  const s = await svela();
  expect(FRASI_PRESE_SU_MAIN.filter((f) => !s(f).length)).toEqual([]);
});
