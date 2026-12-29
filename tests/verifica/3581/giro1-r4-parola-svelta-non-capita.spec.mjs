import { test, expect } from '@playwright/test';
import { lancia } from './_lancia.mjs';

test('r4 una parola fermata in fretta e non capita lo dice', () => {
  test.setTimeout(20 * 60_000);
  const r = lancia('VerificaVoceTest.r4*');
  expect(r.ok, r.uscita.slice(-6000)).toBe(true);
});
