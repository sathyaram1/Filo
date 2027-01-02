import { test, expect } from '../../fixtures/electron.mjs';
import { apriHome, apriAParole } from './aiuti.mjs';

test('r5: «apri la ricerca» a parole lascia il cursore nel campo di ricerca', async ({ app }) => {
  const page = await apriHome(app);
  await apriAParole(app, page, 'cerca');
  await expect(page.locator('#cercaInput')).toBeVisible();
  await page.keyboard.type('bolletta');
  await expect(page.locator('#cercaInput')).toHaveValue('bolletta', { timeout: 3000 });
});
