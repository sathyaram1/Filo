import { test, expect } from '@playwright/test';
import { lancia } from './_lancia.mjs';

test('r4 girare il telefono mentre si parla non ferma l\'ascolto', () => {
  test.setTimeout(20 * 60_000);
  const r = lancia('VerificaCasaTest.r4*');
  expect(r.ok, r.uscita.slice(-6000)).toBe(true);
});
