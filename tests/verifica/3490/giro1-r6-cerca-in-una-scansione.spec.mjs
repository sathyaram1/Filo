import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { apri } from './aiuti.mjs';

test('r6 — cercando in una scansione si dice che le pagine non hanno testo', async ({ app }) => {
  await home(app);
  const p = await apri(app, [{ figura: true }, { figura: true }, { figura: true }]);
  await p.waitForTimeout(800);
  await p.keyboard.press('Control+f');
  await expect(p.locator('.pdf-cerca-campo')).toBeFocused();
  await p.keyboard.type('fede');
  await expect(p.locator('.pdf-elenco')).toContainText(/immagin|scansion|senza testo|non (?:ha|hanno|c.è) (?:del )?testo/i, { timeout: 5000 });
});
