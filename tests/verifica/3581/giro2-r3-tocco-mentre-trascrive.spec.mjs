import { test, expect } from '@playwright/test';
import { lancia } from './_lancia.mjs';

test('r3 un tocco mentre trascrive con la rete lenta si vede subito', () => {
  test.setTimeout(20 * 60_000);
  const r = lancia('VerificaDueTest.r3*');
  expect(r.ok, r.uscita.slice(-6000)).toBe(true);
});
