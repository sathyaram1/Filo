// Giro 2 di #794.2: un commento in coda a una riga di codice che continua sotto si legge unito.
import { test, expect } from '@playwright/test';
import { COMMENTO_IN_CODA } from './giro2-frasi.mjs';

test('r2 un commento in coda al codice che va a capo si legge come una frase sola', async () => {
  const { svela, pezziDelFile } = await import(new URL('../../helpers/formule-vietate.mjs', import.meta.url).href);
  expect(pezziDelFile(COMMENTO_IN_CODA).some((p) => svela(p.testo).length)).toBe(true);
});
