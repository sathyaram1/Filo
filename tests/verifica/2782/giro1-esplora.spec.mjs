import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('esplora fondo', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><body style="margin:0;padding:20px"><textarea id="ta" style="width:400px;height:100px">ciao</textarea>', { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await app.evaluate(({ webContents }) => {
    for (const wc of webContents.getAllWebContents()) wc.send('filo:broadcast', { type: '_spell:native', word: 'ciao', suggestions: ['ciaone'] });
  });
  await page.waitForTimeout(500);
  const b = await page.locator('#ta').boundingBox();
  await page.mouse.click(b.x + 16, b.y + 12, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.pannelli.first()).toBeVisible();
  await page.waitForTimeout(600);
  const fig = await menu.principale.evaluate((m) => [...m.children].map((c) => ({ cls: c.className, h: Math.round(c.getBoundingClientRect().height), txt: c.textContent.slice(0, 40), html: c.outerHTML.slice(0, 160) })));
  console.log(JSON.stringify(fig, null, 1));
  await menu.superficie.screenshot({ path: 'tests/.shots/2782-g1-fondo.png' });
});
