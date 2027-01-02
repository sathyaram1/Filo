import { test, expect } from '../../fixtures/electron.mjs';
import { apriHome, cella, nellElenco, posti, trascina } from './aiuti.mjs';

test('r3 annullata la mossa con Ctrl+Z, l’avviso che la raccontava se ne va', async ({ app }) => {
  const page = await apriHome(app);
  await trascina(page, cella(page, 'volume'), cella(page, 'cerca'));
  const spostate = await posti(page);
  await page.locator('#altroPiu').click();
  await expect(nellElenco(page, 'cronologia')).toBeVisible();
  await trascina(page, nellElenco(page, 'cronologia'), cella(page, 'batteria'));
  await expect(page.locator('#dashFlash')).toContainText('è nel «+»');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => posti(page)).toEqual(spostate);
  await page.waitForTimeout(600);
  expect(await page.locator('#dashFlash').isVisible(), 'dice ancora che la batteria è nel «+»').toBe(false);
});
