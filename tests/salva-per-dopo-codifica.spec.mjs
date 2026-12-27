// #839.4 — Su una pagina che non dichiara la codifica (e su un PDF) la conferma di «Salva per dopo» diceva
// «Apri la lista â€º»: gli stili di Filo arrivavano senza charset e il browser li leggeva con quello della pagina.

import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';

function dispatchAltS(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    globalThis.__filoShortcuts.dispatch('save-for-later', win);
  });
}

async function frecciaDellaConferma(page) {
  const cta = page.locator('.sn-save-confirm-cta');
  await expect(cta, 'la conferma di «Salva per dopo» non è comparsa').toBeVisible({ timeout: 8000 });
  return cta.evaluate((el) => el.textContent + getComputedStyle(el, '::after').content.replace(/^"|"$/g, ''));
}

test('pagina senza codifica dichiarata: la conferma dice «Apri la lista ›»', async ({ app, openTab, testServer }) => {
  // Servita come text/html senza charset, coi byte di una pagina latina: è il caso delle pagine vecchie.
  const url = testServer.asset('<html><head><title>Senza codifica</title></head><body><h1>Vecchia pagina</h1></body></html>', 'text/html');
  const page = await openTab(url);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  expect(await page.evaluate(() => document.characterSet), 'la pagina di prova deve essere letta senza UTF-8').not.toBe('UTF-8');

  await dispatchAltS(app);
  const testo = await frecciaDellaConferma(page);
  expect(testo).toBe('Apri la lista ›');
  expect(testo).not.toContain('â€');
  try { await page.screenshot({ path: 'tests/.shots/salva-per-dopo-codifica.png' }); } catch (_) {}
});

test('PDF: la conferma dice «Apri la lista ›»', async ({ app, openTab, testServer }) => {
  // Il visore di Chromium, che resta a chi spegne il lettore di Filo.
  await app.evaluate(() => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.UPDATE_SETTINGS, settings: { lettorePdf: { attivo: false } } }, { url: 'filo://preferences/preferences.html' }));
  const url = testServer.asset(readFileSync('tests/fixtures/documenti/documento-con-testo.pdf'), 'application/pdf');
  const page = await openTab(url);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });

  await dispatchAltS(app);
  const testo = await frecciaDellaConferma(page);
  expect(testo).toBe('Apri la lista ›');
});
