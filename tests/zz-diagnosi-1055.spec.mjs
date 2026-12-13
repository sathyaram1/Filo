// Diagnosi temporanea #1055.1: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

test('Detta su un sito', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><body><input id="campo" style="width:300px"></body>');
  await page.locator('#campo').click({ button: 'right' });
  const detta = menuDi(page).icona('dictate');
  await expect(detta).toBeVisible();
  await detta.hover();
  await page.waitForTimeout(300);
  console.log('NOME', JSON.stringify(await menuDi(page).nome.textContent()), JSON.stringify(await detta.evaluate((b) => ({ ...b.dataset }))));
});
