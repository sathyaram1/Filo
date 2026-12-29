import { test, expect } from '@playwright/test';
import { lancia } from './_lancia.mjs';

test('r1 chi ha chiesto a voce e ha corretto il testo trova «Ascolta»', () => {
  test.setTimeout(20 * 60_000);
  const r = lancia('VerificaCasaTest.r1*');
  expect(r.ok, r.uscita.slice(-6000)).toBe(true);
});
