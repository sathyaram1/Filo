import { test, expect } from '@playwright/test';
import { lancia } from './_lancia.mjs';

test('r3 una voce normale a un metro dal telefono si sente', () => {
  test.setTimeout(20 * 60_000);
  const r = lancia('VerificaVoceTest.r3*');
  expect(r.ok, r.uscita.slice(-6000)).toBe(true);
});
