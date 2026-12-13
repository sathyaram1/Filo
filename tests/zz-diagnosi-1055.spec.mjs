// Diagnosi temporanea #1055.1: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

for (const strato of [null, false]) {
  test.describe(`strato ${strato}`, () => {
    test.use({ stratoDelMenu: strato });
    test('Detta nella home', async ({ app }) => {
      const page = await home(app);
      await page.locator('#input').click({ button: 'right' });
      const menu = menuDi(page);
      const detta = menu.icona('dictate');
      await expect(detta).toBeVisible();
      await detta.hover();
      await page.waitForTimeout(300);
      const info = await menu.valuta(() => {
        const T = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test;
        const q = (s) => (T ? T.trova(s) : document.querySelector(s));
        const m = q('.sn-menu');
        const icone = m ? [...m.querySelectorAll('.sn-menu-griglia .sn-menu-row-btn')].map((b) => b.getAttribute('aria-label')) : [];
        const n = q('.sn-menu-nome');
        return { w: m && m.getBoundingClientRect().width, icone, nome: n && n.textContent, font: n && getComputedStyle(n).font };
      });
      console.log('INFO', strato, JSON.stringify(info));
    });
  });
}
