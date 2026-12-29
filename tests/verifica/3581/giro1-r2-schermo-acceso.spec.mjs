import { test, expect } from '@playwright/test';
import { lancia } from './_lancia.mjs';

test('r2 mentre si parla lo schermo non si spegne', () => {
  test.setTimeout(20 * 60_000);
  const r = lancia('VerificaCasaTest.r2*');
  expect(r.ok, r.uscita.slice(-6000)).toBe(true);
});
