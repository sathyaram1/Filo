import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

test('debug', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ strumentiSviluppo: { enabled: true } }));
  const page = await testServer.openReady(openTab, '<title>x</title><h1 id="t">Titolo</h1>');
  await page.locator('#t').click({ button: 'right' });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();
  const etichette = await menuDi(page).locator('.sn-menu-row-btn, [aria-label]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || e.className));
  console.log(JSON.stringify(etichette));
});
