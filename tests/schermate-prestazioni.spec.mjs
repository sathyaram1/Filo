// Provvisorio (#3183): le stesse pagine sul ramo e su main, da confrontare a occhio.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const PAGINE = {
  home: 'filo://dashboard/dashboard.html',
  download: 'filo://downloads/downloads.html',
  impostazioni: 'filo://options/options.html',
  cronologia: 'filo://history/history.html',
};

test('schermate delle pagine toccate', async ({ openTab, testServer }) => {
  const scatta = async (page, nome) => {
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `tests/.shots/3183-${nome}.png` });
    await page.locator('body').click({ button: 'right', position: { x: 300, y: 60 } });
    const menu = menuDi(page).locator('.sn-menu').first();
    await expect(menu).toBeVisible();
    await menu.screenshot({ path: `tests/.shots/3183-${nome}-menu.png` });
  };
  for (const [nome, url] of Object.entries(PAGINE)) {
    const page = await openTab(url);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1');
    await scatta(page, nome);
  }
  await scatta(await testServer.openReady(openTab, '<title>Prova</title><h1>Un sito</h1><p>Perché però città, 日本語 e così via.</p>'), 'web');
});
