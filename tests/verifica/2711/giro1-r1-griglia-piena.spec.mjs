// #2711 giro 1, rilievo 1 — a griglia piena un sito aggiunto finisce nel «+» senza che l'utente lo veda né lo sappia.

import { test, expect } from '../../fixtures/electron.mjs';
import { nuovaHome, griglia, aggiungiSito, chat } from './aiuto.mjs';

test('r1 a griglia piena il sito aggiunto si vede, o un avviso dice che è nel «+»', async ({ app, shell }) => {
  const page = await nuovaHome(app, shell);
  await expect(griglia(page).locator('.dash-altro-app[aria-label="Profilo"]')).toBeVisible();
  await page.waitForTimeout(1500);
  const libere = await griglia(page).locator('.dash-altro-cella.vuota').count();
  for (let i = 0; i < libere; i++) await chat(app, { operazione: 'aggiungi', elemento: `sito${i}.example.org` });
  await expect(griglia(page).locator('.dash-altro-cella.vuota')).toHaveCount(0);

  await aggiungiSito(page, page.locator('#altroPiu'), 'youtube.com');
  await expect(page.locator('#altroPiu .dash-altro-nome')).toHaveText('1');
  const yt = page.locator('#altro .dash-altro-app[data-collegamento][aria-label="youtube.com"]');
  const avviso = page.getByText(/youtube\.com[^\n]*«\+»/);
  await expect.poll(async () => (await yt.isVisible()) || (await avviso.isVisible()), {
    message: 'il sito aggiunto è finito nel «+» chiuso, senza un avviso', timeout: 3000,
  }).toBe(true);
});
