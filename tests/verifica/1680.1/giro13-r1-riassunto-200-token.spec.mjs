// #1680.1 giro 13: dopo il riallineamento il tetto del riassunto di una scheda resta a 3,5 caratteri per token, mentre
// main conta i token col fattore di tutto Filo (2): la scheda può superare i 200 token della spec.
import { test, expect } from '@playwright/test';
import '../../../src/shared/filoContesto.js';
import '../../../src/shared/schede.js';

test('r1 il riassunto più lungo che la scheda accetta sta nei 200 token, contati come li conta Filo', () => {
  const S = globalThis.SN_SCHEDE;
  const C = globalThis.SN_FILO_CONTESTO;
  expect(S.validaScheda({ riassunto: 'x'.repeat(S.RIASSUNTO_MAX) }, '1').some((m) => /«riassunto» è lungo/.test(m))).toBe(false);
  expect(C.stimaToken('x'.repeat(S.RIASSUNTO_MAX))).toBeLessThanOrEqual(200);
});
