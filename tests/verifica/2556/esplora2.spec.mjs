import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';

mkdirSync('tests/.shots', { recursive: true });
const SITO = `<!doctype html><html><head><title>Prova</title></head>
  <body style="margin:0;padding:40px;font:18px Georgia;background:#fdf6e3">
  <p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p></body></html>`;

test('prima e dopo', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await page.locator('#vai').click({ button: 'right' });
  await expect(menu.piu).toBeVisible();
  await menu.superficie.screenshot({ path: 'tests/.shots/v2556-menu.png' });
  const ic = menu.icona('share');
  if (!(await ic.isVisible())) await menu.piu.click();
  await ic.click({ button: 'right' });
  await page.waitForTimeout(500);
  await menu.superficie.screenshot({ path: 'tests/.shots/v2556-icona.png' });
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  const pref = await openTab('filo://preferences/preferences.html#sec-menu-icone');
  await pref.waitForTimeout(800);
  await pref.screenshot({ path: 'tests/.shots/v2556-pref.png' });
});
