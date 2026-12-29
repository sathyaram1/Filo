import { test, expect } from '@playwright/test';
import { lancia } from './_lancia.mjs';

test('r2 con una radio che parla nella stanza l\'ascolto si ferma quando chi chiede ha finito', () => {
  test.setTimeout(20 * 60_000);
  const r = lancia('VerificaDueTest.r2*');
  expect(r.ok, r.uscita.slice(-6000)).toBe(true);
});
