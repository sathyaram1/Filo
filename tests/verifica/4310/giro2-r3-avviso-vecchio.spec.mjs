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
  const ancora = await page.locator('#dashFlash').isVisible();
  if (ancora) {
    console.log('## avviso ancora:', await page.locator('#dashFlash').innerText());
    await page.locator('#dashFlash').getByText('Annulla').click();
    await page.waitForTimeout(800);
    console.log('## dopo Annulla', JSON.stringify(await posti(page)), 'uguali', JSON.stringify(await posti(page)) === JSON.stringify(spostate));
  }
  expect(ancora).toBe(false);
});
