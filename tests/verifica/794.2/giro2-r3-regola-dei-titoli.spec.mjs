// Giro 2 di #794.2: la regola dei titoli, sui sinonimi e sui titoli delle prove di prodotto. Le frasi stanno nel file accanto.
import { test, expect } from '@playwright/test';
import { TITOLI_DA_PRENDERE, TITOLI_DI_PRODOTTO } from './giro2-frasi.mjs';

const regole = async () => (await import(new URL('../../helpers/formule-vietate.mjs', import.meta.url).href)).TITOLI;

test('r3 la regola dei titoli prende le stesse frasi dette con altri verbi', async () => {
  const TITOLI = await regole();
  expect(TITOLI_DA_PRENDERE.filter((t) => !TITOLI.some((r) => r.test(t)))).toEqual([]);
});

test('r3 la regola dei titoli lascia stare i titoli delle prove di prodotto', async () => {
  const TITOLI = await regole();
  expect(TITOLI_DI_PRODOTTO.filter((t) => TITOLI.some((r) => r.test(t)))).toEqual([]);
});
