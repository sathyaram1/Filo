// #495 — la regola "nessun numero finché il dato non c'è" in Gestione: caricamento fallito → le schede restano col
// solo nome. Il caso della pagina gemella è uscito con la pagina tolta (#1051).

import { test, expect } from '../../fixtures/electron.mjs';

// Gestione: caricamento fallito, poi l'owner clicca in giro.
test('#495/vfx3 — gestione: caricamento fallito → nessun numero, nemmeno cambiando scheda', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());

  // Nessun dato è mai arrivato in questo ambiente (nessun Firestore).
  for (const t of ['queue', 'resolved', 'archived', 'inbox']) {
    await page.evaluate((x) => window.__mgTest.setTab(x), t);
  }
  const testi = await page.locator('.mg-tab[data-tab]').allInnerTexts();
  for (const t of testi) expect(t, `scheda "${t}"`).not.toMatch(/\(\d/);
});
