// Esplorazione del giro 2 di #3254: aspetto della riga in Preferenze.
import { test, expect } from '../../fixtures/electron.mjs';

for (const tema of ['light', 'dark']) test(`preferenze ${tema}`, async ({ openTab }) => {
  const page = await openTab('filo://preferences/preferences.html');
  await expect(page.locator('#schedePagineGiudizio')).toBeChecked({ timeout: 8000 });
  await page.emulateMedia({ colorScheme: tema });
  await page.locator('#schedePagineGiudizio').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `tests/.shots/3254-pref-${tema}.png` });
});
