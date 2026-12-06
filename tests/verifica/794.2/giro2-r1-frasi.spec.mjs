// Giro 2 di #794.2: le frasi che la sentinella deve prendere, scritte in altre forme. Le frasi stanno nel file accanto.
import { test, expect } from '@playwright/test';
import { FRASI_DA_PRENDERE } from './giro2-frasi.mjs';

test('r1 la sentinella delle frasi prende il participio, i verbi e le persone non ancora in elenco', async () => {
  const { svela } = await import(new URL('../../helpers/formule-vietate.mjs', import.meta.url).href);
  const passate = FRASI_DA_PRENDERE.filter((f) => !svela(f).length);
  expect(passate).toEqual([]);
});
