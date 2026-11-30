import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('esplora salto', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><body style="margin:0;padding:20px"><textarea id="ta" style="width:400px;height:100px">ciao</textarea>', { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  const b = await page.locator('#ta').boundingBox();
  await page.mouse.click(b.x + 30, b.y + 30, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.pannelli.first()).toBeVisible();
  const misura = () => menu.principale.evaluate((m) => {
    const n = m.querySelector('.sn-menu-nome');
    const cs = getComputedStyle(n);
    const ic = m.querySelector('.sn-menu-griglia .sn-menu-row-btn').getBoundingClientRect();
    const rn = n.getBoundingClientRect();
    return { menuTop: m.getBoundingClientRect().top, nomeTop: rn.top, nomeH: rn.height, iconaTop: ic.top, cls: n.className, html: n.innerHTML.slice(0, 200), boxSizing: cs.boxSizing, h: cs.height, lh: cs.lineHeight, pad: cs.padding };
  });
  const out = [await misura()];
  const icone = menu.locator('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia .sn-menu-row-btn:visible');
  for (let i = 0; i < Math.min(3, await icone.count()); i++) { await icone.nth(i).hover(); out.push(await misura()); }
  await page.mouse.move(5, 5); await page.waitForTimeout(300); out.push(await misura());
  console.log(JSON.stringify(out, null, 1));
});
