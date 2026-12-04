import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('sonda icone del menu', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><body style="margin:0;padding:40px;height:1200px"><p><a id="vai" href="https://esempio.it/x">un collegamento</a></p><div id="vuoto" style="height:300px"></div></body>');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  const out = {};
  for (const sel of ['#vai', '#vuoto']) {
    await page.locator(sel).click({ button: 'right' });
    const menu = menuDi(page);
    await expect(menu.locator('.sn-menu-row:not(.sn-menu-altro)')).toBeVisible();
    out[sel] = { fila: await menu.locator('.sn-menu-row:not(.sn-menu-altro) [data-sn-icon-id]').evaluateAll((e) => e.map((x) => x.dataset.snIconId)) };
    const piu = menu.locator('.sn-menu-row:not(.sn-menu-altro) .sn-menu-row-overflow');
    if (await piu.count()) {
      await piu.click();
      await page.waitForTimeout(500);
      out[sel].altro = await menu.locator('.sn-menu-altro [data-sn-icon-id]').evaluateAll((e) => e.map((x) => x.dataset.snIconId));
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }
  console.log('SONDA', JSON.stringify(out));
});
