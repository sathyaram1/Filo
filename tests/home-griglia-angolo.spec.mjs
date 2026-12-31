// #2865 — la griglia delle app della home sta verso l'angolo in alto a destra, soprattutto a destra, e le sue icone
// sono più grandi; tutte e due le misure sono token (home.lato.destro, home.app.icona) che l'utente cambia dal vivo.
// Le foto, chiara e scura, vanno in tests/.shots/.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homeIntera, TASTO } from './helpers/tastiHome.mjs';

const SHOTS = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

function misure(page) {
  return page.evaluate(() => {
    const griglia = document.querySelector('#altro .dash-altro-griglia.vista').getBoundingClientRect();
    const sinistra = document.getElementById('left').getBoundingClientRect();
    const prima = document.querySelector('#altro .dash-altro-griglia.vista > .dash-altro-cella').getBoundingClientRect();
    const icone = [...document.querySelectorAll('#altro .dash-altro-griglia.vista .dash-altro-app svg')]
      .filter((s) => s.getClientRects().length)
      .map((s) => Math.round(s.getBoundingClientRect().width));
    return {
      destra: innerWidth - griglia.right,
      sinistra: sinistra.left,
      alto: prima.top,
      icone,
      cerca: Math.round(document.querySelector('#altro [data-id="cerca"] svg').getBoundingClientRect().height),
      scorreDiLato: document.documentElement.scrollWidth > innerWidth,
    };
  });
}

const token = (shell, t) => shell.evaluate((x) => window.filoShell.message({ type: 'update_settings', settings: { themeTokens: x } }), t);

test('la griglia delle app sta verso l\'angolo in alto a destra, con icone più grandi, e le due misure si cambiano dal vivo', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await homeIntera(app);
  const page = await openTab('filo://newtab/');
  await expect(page.locator(TASTO('cerca'))).toBeVisible({ timeout: 10_000 });

  const m = await misure(page);
  // Più vicina al bordo destro che la colonna sinistra al suo, e vicina all'alto.
  // Prima stava a 42 px dal bordo; il margine in più è la barra di scorrimento sottile della colonna, se c'è.
  expect(m.destra).toBeLessThanOrEqual(28);
  expect(m.destra).toBeLessThan(m.sinistra);
  expect(m.alto).toBeLessThan(24);
  // Ogni icona della griglia ha la misura nuova.
  expect(m.icone.length).toBeGreaterThan(3);
  expect(new Set(m.icone)).toEqual(new Set([24]));
  expect(m.cerca).toBe(24);
  expect(m.scorreDiLato).toBe(false);

  await page.mouse.move(5, 5);
  await page.screenshot({ path: join(SHOTS, '2865-griglia-chiara.png') });
  await page.evaluate(() => { document.documentElement.dataset.snTheme = 'dark'; });
  await page.screenshot({ path: join(SHOTS, '2865-griglia-scura.png') });
  await page.evaluate(() => { document.documentElement.dataset.snTheme = 'light'; });

  // Dalle preferenze (o chiedendolo a Filo) le due misure cambiano sulla home aperta, e tornano come prima.
  await token(shell, { 'home.app.icona': '32px', 'home.lato.destro': '60px' });
  await expect.poll(async () => (await misure(page)).cerca, { timeout: 8_000 }).toBe(32);
  const lontana = await misure(page);
  expect(lontana.destra).toBeGreaterThanOrEqual(60);
  expect(lontana.destra).toBeLessThanOrEqual(76);
  await token(shell, {});
  await expect.poll(async () => (await misure(page)).cerca, { timeout: 8_000 }).toBe(24);

  // Nella finestra stretta la griglia resta nella pagina, senza scorrere di lato.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs).setSize(600, 760));
  await expect.poll(() => page.evaluate(() => innerWidth)).toBeLessThanOrEqual(720);
  const s = await misure(page);
  expect(s.destra).toBeGreaterThanOrEqual(0);
  expect(s.scorreDiLato).toBe(false);
});
