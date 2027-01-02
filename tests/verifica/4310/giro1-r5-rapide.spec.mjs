import { test, expect } from '../../fixtures/electron.mjs';
import { apriHome, cella } from './aiuti.mjs';

test('r5: le Impostazioni rapide messe nella griglia mostrano interi i loro pulsanti', async ({ app }) => {
  const page = await apriHome(app);
  await app.evaluate(async () => {
    const vuoti = (n) => new Array(n).fill(null);
    await chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME]: { versione: 3, unica: true, tolte: [], destra: [], riposti: [], griglia: ['ora', ...vuoti(2), 'rapide', ...vuoti(16)], misure: { rapide: [3, 1] } } });
  });
  await page.reload();
  await expect(cella(page, 'rapide')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1200);
  const tagliati = await cella(page, 'rapide').evaluate((c) => {
    const r = c.getBoundingClientRect();
    return [...c.querySelectorAll('button')].filter((b) => b.offsetParent && b.innerText.trim()).map((b) => [b.innerText.trim(), b.getBoundingClientRect()])
      .filter(([, q]) => (q.left < r.right && q.right > r.right + 1) || (q.top < r.bottom && q.bottom > r.bottom + 1)).map(([t]) => t);
  });
  expect(tagliati).toEqual([]);
});
