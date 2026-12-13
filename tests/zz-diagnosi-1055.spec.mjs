// Diagnosi temporanea #1055.1: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

for (const strato of [null, false]) {
  test.describe(`strato ${strato}`, () => {
    test.use({ stratoDelMenu: strato });
    test('lettera dal tasto destro', async ({ app }) => {
      await homeIntera(app);
      const page = await home(app);
      await page.reload();
      await page.waitForLoadState('domcontentloaded');
      await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
      const cerca = page.locator('#altro .dash-altro-app[data-id="cerca"]');
      console.log('PRIMA', strato, await cerca.getAttribute('title'));
      await cerca.click({ button: 'right' });
      await menuDi(page).scegli('Assegna una lettera');
      await expect(page.locator('#dashFlash')).toContainText('Premi la lettera');
      await page.keyboard.press('c');
      await page.waitForTimeout(1500);
      console.log('DOPO', strato, await cerca.getAttribute('title'), JSON.stringify(await page.evaluate(() => ({
        trascina: document.querySelector('#altro')?.className, presa: !!document.querySelector('.presa'), flash: document.querySelector('#dashFlash')?.textContent,
      }))));
    });
  });
}
