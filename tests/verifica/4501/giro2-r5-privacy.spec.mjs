// Nella pagina della privacy «Il guardiano» è un punto dell'elenco, non la coda di quello della chat.
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

test('r5 «Il guardiano» è un punto a sé nella pagina della privacy', async ({ page }) => {
  await page.setContent(readFileSync(join(process.cwd(), 'site/transparency/privacy-completa.html'), 'utf8'));
  await expect(page.locator('li', { hasText: 'Il guardiano.' }).first()).toBeAttached();
  const inizi = await page.locator('li').evaluateAll((l) => l.map((e) => e.textContent.trim().slice(0, 30)));
  expect(inizi.some((t) => t.startsWith('Il guardiano.')), 'la voce è in coda a un\'altra').toBe(true);
});
