// #2378.2 giro 2 — un clic in un altro punto della pagina non è scrivere nell'editor: la bozza del sito che arriva
// subito dopo fa ritirare Filo lo stesso.
import { test, expect } from '../../fixtures/electron.mjs';
import { pagina, ricarica, scrive, testo } from './aiuti.mjs';

test('r4 bozza del sito tardi, un clic altrove un attimo prima: Filo toglie la sua', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, pagina({ bozza: 5500, modo: 'aggiunge' }));
  await scrive(page, app, 'testo di Filo');
  await page.evaluate(() => localStorage.setItem('bozza', 'bozza del sito'));
  await ricarica(page);
  await expect.poll(() => testo(page), { timeout: 5000 }).toBe('testo di Filo');
  await page.waitForTimeout(Math.max(0, 4900 - await page.evaluate(() => performance.now())));
  await page.locator('#vuoto').click();
  await expect.poll(() => testo(page), { timeout: 4000 }).toContain('bozza del sito');
  await page.waitForTimeout(3500);
  expect(await testo(page)).toBe('bozza del sito');
});
