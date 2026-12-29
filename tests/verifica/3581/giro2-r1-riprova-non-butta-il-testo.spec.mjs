import { test, expect } from '@playwright/test';
import { lancia } from './_lancia.mjs';

test('r1 «Riprova» dopo un «Continua a voce» andato male non butta ciò che era scritto', () => {
  test.setTimeout(20 * 60_000);
  const r = lancia('VerificaDueTest.r1*');
  expect(r.ok, r.uscita.slice(-6000)).toBe(true);
});
