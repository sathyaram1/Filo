import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

for (const h of [800, 700, 600]) {
  test(`esplora ${h}`, async ({ app }) => {
    await homeIntera(app);
    await app.evaluate(({ BrowserWindow }, hh) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).setSize(1366, hh), h);
    const page = await home(app);
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(SHOTS, `esplora-${h}-chiuso.png`) });
    await page.locator('#altroPiu').click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(SHOTS, `esplora-${h}-aperto.png`) });
    const info = await page.evaluate(() => {
      const col = document.getElementById('right');
      const c = col.getBoundingClientRect();
      const r = (n) => { if (!n) return null; const b = n.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) }; };
      const fuori = [...document.querySelectorAll('#altroFuori .dash-altro-app')].map((b) => {
        const x = b.getBoundingClientRect();
        const cx = x.left + x.width / 2; const cy = x.top + x.height / 2;
        const top = document.elementFromPoint(cx, cy);
        return { id: b.dataset.id, ...r(b), visibile: b.contains(top), sopra: top && (top.id || top.className) };
      });
      const bottomEl = document.elementFromPoint(c.left + c.width / 2, c.bottom - 5);
      return { win: innerHeight, col: r(col), scrollTop: col.scrollTop, scrollH: col.scrollHeight, clientH: col.clientHeight, piu: r(document.getElementById('altroPiu')), pannello: r(document.getElementById('altroFuori')), fuori, bottomEl: bottomEl && (bottomEl.id + ' ' + bottomEl.className) };
    });
    console.log(h, JSON.stringify(info, null, 1));
  });
}
