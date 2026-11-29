// Sonda del giro 5: con icone e colonne al massimo, il menu aperto nell'angolo in basso a destra, col «+» aperto,
// resta dentro la finestra e ogni icona si vede intera.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');
mkdirSync(SHOTS, { recursive: true });

const SITO = `<!doctype html><html><head><title>Bordo</title></head>
  <body style="margin:0;height:100vh;font:16px sans-serif;position:relative">
  <textarea id="campo" style="position:absolute;right:4px;bottom:4px;width:220px;height:60px">Una frase di prova da selezionare</textarea>
  <a id="vai" href="https://esempio.it/x" style="position:absolute;right:6px;bottom:90px">collegamento</a>
  </body></html>`;

async function fuori(menu) {
  return menu.valuta(() => {
    const m = document.querySelector('.sn-menu:not(.sn-menu-sub)');
    const r = m.getBoundingClientRect();
    const tagliate = [...m.querySelectorAll('.sn-menu-griglia .sn-menu-row-btn')].filter((b) => b.getClientRects().length)
      .filter((b) => { const q = b.getBoundingClientRect(); return q.left < 0 || q.top < 0 || q.right > innerWidth + 0.5 || q.bottom > innerHeight + 0.5; })
      .map((b) => b.getAttribute('aria-label'));
    return { menu: { l: r.left, t: r.top, r: r.right, b: r.bottom }, finestra: { w: innerWidth, h: innerHeight }, tagliate };
  });
}

for (const [nome, opz] of [['di serie', null], ['al massimo', { icona: 32, colonne: 12 }]]) {
  test(`icone ${nome}: nell'angolo col «+» aperto il menu resta nella finestra`, async ({ app, openTab, testServer }) => {
    if (opz) await app.evaluate((_, o) => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: o }), opz);
    const page = await testServer.openReady(openTab, SITO);
    const menu = menuDi(page);
    for (const quale of ['campo', 'vai']) {
      if (quale === 'campo') {
        await page.locator('#campo').click();
        await page.locator('#campo').evaluate((t) => t.setSelectionRange(4, 15));
      }
      const box = await page.locator(`#${quale}`).boundingBox();
      await page.mouse.click(box.x + box.width - 4, box.y + box.height - 4, { button: 'right' });
      await expect(menu.locator('.sn-menu-griglia').first()).toBeVisible();
      const piu = menu.locator('.sn-menu-griglia .sn-menu-row-overflow');
      if (await piu.count()) { await piu.click(); await new Promise((ok) => setTimeout(ok, 400)); }
      const s = await fuori(menu);
      await page.screenshot({ path: resolve(SHOTS, `giro5-bordo-${quale}-${opz ? 'max' : 'serie'}.png`) });
      expect(s.tagliate, JSON.stringify(s)).toEqual([]);
      expect(s.menu.r).toBeLessThanOrEqual(s.finestra.w + 0.5);
      expect(s.menu.b).toBeLessThanOrEqual(s.finestra.h + 0.5);
      expect(s.menu.t).toBeGreaterThanOrEqual(0);
      await page.keyboard.press('Escape');
    }
  });
}
