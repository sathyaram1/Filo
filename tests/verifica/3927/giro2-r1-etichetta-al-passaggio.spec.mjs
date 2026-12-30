// #3927 giro 2, rilievo 1 — col testo ingrandito l'etichetta che compare passando su un'icona della home sta accanto all'icona.

import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

for (const scala of [1, 1.5]) {
  test(`r1 testo ${scala * 100}%: il nome al passaggio di un'icona compare accanto all'icona, intero nella finestra`, async ({ app }) => {
    test.setTimeout(60_000);
    await homeIntera(app);
    let page = await home(app);
    await page.evaluate((s) => window.filo.message({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { textScale: s } }), scala);
    await page.reload();
    page = await home(app);
    await expect.poll(() => page.evaluate(() => document.documentElement.style.zoom || '1')).toBe(String(scala));
    await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
    const vista = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    for (const sel of ['#altroPiu', '#sendBtn']) {
      const icona = page.locator(sel);
      await page.mouse.move(640, 300);
      await expect(page.locator('[data-sn-fumetto]:popover-open')).toHaveCount(0);
      await icona.hover();
      const nome = page.locator('[data-sn-fumetto]:popover-open');
      await expect(nome).toHaveCount(1, { timeout: 5_000 });
      const r = await nome.boundingBox();
      const a = await icona.boundingBox();
      await page.screenshot({ path: `tests/.shots/3927-g2-nome-${scala * 100}-${sel.slice(1)}.png` });
      const dove = `${sel}: etichetta ${JSON.stringify(r)} per ${JSON.stringify(a)} in ${vista.w}x${vista.h}`;
      const stacco = (da, lungo, dB, lB) => Math.max(0, dB - (da + lungo), da - (dB + lB));
      expect.soft(stacco(r.x, r.width, a.x, a.width), dove).toBeLessThan(20);
      expect.soft(stacco(r.y, r.height, a.y, a.height), dove).toBeLessThan(20);
      expect.soft(r.x + r.width, dove).toBeLessThanOrEqual(vista.w + 1);
      expect.soft(r.y + r.height, dove).toBeLessThanOrEqual(vista.h + 1);
    }
  });
}
