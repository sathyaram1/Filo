import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

// La copia salvata porta i campi compilati: visto aprendola con un altro programma dopo aver scritto «Rossi».
test('r7 — Filo non dice che «Salva una copia» perde ciò che si è scritto nei campi', async ({ app }) => {
  await home(app);
  const detto = await app.evaluate(() => JSON.stringify(globalThis.SN_CAPABILITIES));
  expect(detto).toContain('Leggere un PDF');
  expect(detto).not.toMatch(/Salva una copia» dà il documento com.era/);
});
