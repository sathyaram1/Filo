// #2782.2 — repro provvisoria: cosa c'è nel menu sotto la proposta del correttore.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

test('repro', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0">
    <textarea id="ta" style="position:absolute;left:40px;top:40px;width:420px;height:80px;font:24px monospace;padding:10px">ciiao come stai</textarea></body>`);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#ta').click();
  const box = await page.locator('#ta').boundingBox();
  await page.mouse.click(box.x + 10 + 30, box.y + 10 + 14, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.tabs.find((t) => t.id === tm.activeId).view.webContents.send('filo:broadcast', { type: '_spell:native', word: 'ciiao', suggestions: ['ciao', 'chiao'] });
  });
  await expect(menu.locator('.sn-menu-correction')).toBeVisible({ timeout: 5000 });
  await new Promise((r) => { setTimeout(r, 800); });
  const dump = await page.evaluate(() => {
    const m = document.querySelector('.sn-menu:not(.sn-menu-sub)');
    const st = getComputedStyle(m);
    return { pad: st.padding, h: m.getBoundingClientRect().height, figli: [...m.children].map((c) => {
      const r = c.getBoundingClientRect(); const s = getComputedStyle(c);
      return `${c.tagName}.${c.className} d=${s.display} h=${r.height} y=${r.top} hidden=${c.hidden} m=${s.margin} p=${s.padding} txt=${(c.textContent || '').slice(0, 40)}`;
    }) };
  });
  console.log(JSON.stringify(dump, null, 1));
  await page.screenshot({ path: 'tests/.shots/correttore-menu-in-fondo.png' });
});
