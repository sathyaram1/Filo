import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

test('debug larghezza', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><title>Come si fa il pane</title><body style="margin:0;padding:40px"><video id="film" width="900" height="500" style="background:#222;display:block"></video></body>');
  const menu = menuDi(page);
  await page.locator('#film').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(300);
  const d = await menu.valuta(() => {
    const root = document.querySelector('.sn-menu:not(.sn-menu-sub)');
    const g = root.querySelector('.sn-menu-griglia');
    const row = g.querySelector('.sn-menu-row');
    const mis = g.querySelector('.sn-menu-nome-misura');
    const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.width)]; };
    return { root: r(root), g: r(g), row: r(row), mis: mis && r(mis), jc: getComputedStyle(row).justifyContent, cols: getComputedStyle(row).gridTemplateColumns,
      btns: [...row.children].filter((b) => b.getClientRects().length).map(r), href: [...document.styleSheets].map((s) => s.href), url: location.href };
  });
  console.log(JSON.stringify(d));
});
