import { test, expect } from '../../fixtures/electron.mjs';
import { computer, MB } from './aiuto.mjs';

test('r8: un modello letto due mesi fa non è «fermo da 13 mesi»', async ({ app }) => {
  test.setTimeout(90_000);
  const pc = await computer(app);
  pc.scrivi('modelli/llama.gguf', Buffer.alloc(501 * MB, 1), 400, 65);
  expect(await pc.notteEMattina()).toBe('detto');
  const [{ testo }] = await pc.messaggi();
  expect(testo).toContain('modello di intelligenza artificiale');
  expect(testo).not.toContain('13 mesi');
});
