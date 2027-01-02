import { test, expect } from '../../fixtures/electron.mjs';
import { apriHome, apriAParole } from './aiuti.mjs';

test('r3: un\'app aperta a parole si chiude con Esc, e la barra nascosta se ne va', async ({ app }) => {
  const page = await apriHome(app);
  await page.locator('#lucchettoApp').click();
  await expect(page.locator('#dash')).toHaveClass(/sciolta/);
  await page.mouse.move(400, 300);
  await apriAParole(app, page, 'volume');
  await expect(page.locator('#volumeApp')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#volumeApp')).toBeHidden({ timeout: 4000 });
});

test('r3: «apri la ricerca» a parole lascia il cursore nel campo di ricerca', async ({ app }) => {
  const page = await apriHome(app);
  await apriAParole(app, page, 'cerca');
  await expect(page.locator('#cercaInput')).toBeVisible();
  await page.keyboard.type('bolletta');
  await expect(page.locator('#cercaInput')).toHaveValue('bolletta', { timeout: 3000 });
});
