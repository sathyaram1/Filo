import { test, expect } from '@playwright/test';
import { lancia } from './_lancia.mjs';

test('r5 col carattere più grande il testo in attesa si vede tutto', () => {
  test.setTimeout(20 * 60_000);
  const r = lancia('VerificaCasaTest.r5*');
  expect(r.ok, r.uscita.slice(-6000)).toBe(true);
});
