// Chi chiude una segnalazione senza la frase riceve un promemoria: deve chiedere la frase come la vuole la regola nuova.
import { test, expect } from '@playwright/test';
import { avvisoFrase } from '../../../scripts/owner-feedback.mjs';

test('r3 il promemoria della frase per chi ha segnalato non chiede più «una riga»', () => {
  const avviso = avvisoFrase({ unite: 2, userNote: '' }, '3487');
  expect(avviso).toContain('--frase');
  expect(avviso).not.toMatch(/una riga/i);
});
