import { test, expect } from '../../fixtures/electron.mjs';
import { apriHome, cella } from './aiuti.mjs';

const inVista = (page) => page.evaluate(() => document.getElementById('destra').getBoundingClientRect().left < innerWidth - 100);

test('r2 col riquadro del volume aperto la barra nascosta resta fuori', async ({ app }) => {
  const page = await apriHome(app);
  await page.locator('#lucchettoApp').click();
  await page.mouse.move(400, 300, { steps: 4 });
  await expect.poll(() => inVista(page)).toBe(false);
  await page.locator('.pd-striscia').click();
  await expect.poll(() => inVista(page)).toBe(true);
  await page.waitForTimeout(600);
  await cella(page, 'volume').click({ button: 'right' });
  await expect(page.locator('.dash-sis-box')).toBeVisible();
  await page.mouse.move(400, 300, { steps: 5 });
  await page.waitForTimeout(1500);
  await expect(page.locator('.dash-sis-box')).toBeVisible();
  expect(await inVista(page), 'la barra da cui viene il riquadro').toBe(true);
});
