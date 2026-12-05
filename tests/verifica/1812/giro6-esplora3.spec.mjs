// Verifica #1812 giro 6: esplorazione della home con molte schede chiuse (si cancella prima della critica).

import { test, expect } from '../../fixtures/electron.mjs';
import { campoRicerca } from '../../helpers/tastiHome.mjs';

test('home con 3000 schede: cerca, svuota la ricerca, chiudi una scheda a home aperta, tema scuro', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  const N = 3000;
  await app.evaluate(async (_e, n) => {
    await globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } });
    const base = Date.now() - n * 60_000;
    const voci = Array.from({ length: n }, (_, i) => ({
      id: `tante-${i}`, url: `https://sito-${i}.test/pagina`, title: `Pagina ${i}`,
      openedAt: new Date(base + i * 60_000 - 30_000).toISOString(), closedAt: new Date(base + i * 60_000).toISOString(),
    }));
    await globalThis.SN_ARCHIVED_TABS.importa(voci);
    await globalThis.SN_SCHEDE_NEL_FILO({ unaVolta: false });
  }, N);
  const home = await openTab('filo://newtab/');
  await expect(home.locator('.dash-pagine').first()).toBeAttached({ timeout: 15_000 });
  const stato = () => home.evaluate(() => ({
    righe: document.querySelectorAll('.dash-pagina').length,
    visibili: [...document.querySelectorAll('.dash-pagina')].filter((a) => a.checkVisibility()).length,
    gruppi: document.querySelectorAll('.dash-pagine').length,
    gruppiVisibili: [...document.querySelectorAll('.dash-pagine')].filter((a) => a.checkVisibility()).length,
  }));
  await home.evaluate(() => {
    const g = [...document.querySelectorAll('.dash-pagine')].sort((a, b) => b._gruppo.pagine.length - a._gruppo.pagine.length)[0];
    g.dataset.prova = 'grande';
  });
  const gruppo = home.locator('.dash-pagine[data-prova="grande"]');
  await gruppo.locator('.dash-pagine-testa').click();
  if (await gruppo.locator('.dash-pagine-altre').count()) {
    await gruppo.locator('.dash-pagine-altre').scrollIntoViewIfNeeded();
    await expect.poll(() => gruppo.locator('.dash-pagina').count(), { timeout: 5_000 }).toBeGreaterThan(60);
  }
  const prima = await stato();
  console.log('[esplora3] prima', JSON.stringify(prima));
  await home.screenshot({ path: 'tests/.shots/giro6-home-chiaro.png' });
  await home.evaluate(() => { for (const a of document.querySelectorAll('.dash-pagina')) a._segnata = true; });

  const campo = await campoRicerca(home);
  await campo.pressSequentially('pagina 29', { delay: 20 });
  await expect(home.locator('#cercaRisultati .dash-cerca-voce').first()).toBeVisible({ timeout: 10_000 });
  console.log('[esplora3] durante', JSON.stringify(await stato()));
  await home.screenshot({ path: 'tests/.shots/giro6-home-cerca.png' });
  await campo.fill('');
  await home.waitForTimeout(800);
  const dopo = await stato();
  console.log('[esplora3] dopo svuota', JSON.stringify(dopo));
  console.log('[esplora3] stessi elementi', await home.evaluate(() => [...document.querySelectorAll('.dash-pagina')].filter((a) => a._segnata !== true).length));

  // Una scheda chiusa mentre la home è aperta.
  const u = testServer.html('<!doctype html><title>Nuova chiusa</title><main><p>Testo della nuova.</p></main>', { pubblico: true });
  await app.evaluate(async ({ BrowserWindow }, x) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const attiva = tm.activeId;
    const tab = tm.openTab(x, { activate: false });
    const t = typeof tab === 'object' && tab ? tab : tm.tabs.find((y) => y.id === tab);
    await new Promise((ok) => t.view.webContents.once('did-finish-load', ok));
    tm.closeTab(t.id, { via: 'prova' });
    if (attiva) tm.activateTab?.(attiva);
  }, u);
  await home.waitForTimeout(2000);
  console.log('[esplora3] dopo chiusura', JSON.stringify(await stato()));
  console.log('[esplora3] nuova nel filo', await home.locator('.dash-pagina', { hasText: 'Nuova chiusa' }).count());
  console.log('[esplora3] rifatte dopo chiusura', await home.evaluate(() => [...document.querySelectorAll('.dash-pagina')].filter((a) => a._segnata !== true).length));

  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  await home.waitForTimeout(800);
  await home.screenshot({ path: 'tests/.shots/giro6-home-scuro.png' });
});
