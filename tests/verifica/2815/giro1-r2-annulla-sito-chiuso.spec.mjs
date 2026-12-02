// Verifica #2815, giro 1, rilievo 2: «annulla» sulla riga dello zoom nel filo, con le schede di quel sito chiuse,
// dice «non riuscito» e lo zoom resta ricordato: la scheda nuova sul sito si riapre ingrandita.

import { test, expect } from '../../fixtures/electron.mjs';

const pagina = (n) => `<!doctype html><html><head><meta charset="utf-8"><title>zoom ${n}</title></head>
<body><h1>pagina ${n}</h1><p>testo da ingrandire</p></body></html>`;

async function percentOf(app, page) {
  const url = await page.evaluate(() => location.href);
  const f = await app.evaluate(({ webContents }, u) => {
    for (const wc of webContents.getAllWebContents()) {
      let here = '';
      try { here = wc.getURL(); } catch (_) {}
      if (here === u) return wc.getZoomFactor();
    }
    return null;
  }, url);
  return f == null ? null : Math.round(f * 100);
}

const idDellaScheda = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  for (const w of BrowserWindow.getAllWindows()) {
    const t = w._filoTabs?.tabs?.find((tt) => { try { return tt.view?.webContents?.getURL() === u; } catch (_) { return false; } });
    if (t) return t.id;
  }
  return null;
}, url);

test('r2 annullato dal filo con il sito chiuso, lo zoom non si ricorda più', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(60_000);
  const a = await testServer.openReady(openTab, pagina(1));
  await a.locator('h1').click();
  for (let i = 0; i < 2; i++) await a.keyboard.press('Control+Equal');
  await expect.poll(async () => (await app.evaluate(async () => globalThis.SN_REGISTRO_CAMBI.lista())).filter((e) => e.tipo === 'zoom').length, { timeout: 10_000 }).toBe(1);
  expect(await percentOf(app, a)).toBeGreaterThan(100);
  await shell.evaluate((id) => window.filoShell.tabs.close(id), await idDellaScheda(app, a.url()));

  const casa = await openTab('filo://newtab/');
  const riga = casa.locator('.dash-cambio', { hasText: 'zoom di' });
  await expect(riga).toHaveCount(1);
  await riga.hover();
  await riga.locator('.dash-cambio-annulla', { hasText: 'annulla' }).click();
  await expect(riga, 'l\'annullo dello zoom ricordato non è riuscito').toHaveClass(/dash-cambi-annullato/);

  const b = await testServer.openReady(openTab, pagina(2));
  await b.waitForTimeout(800);
  expect(await percentOf(app, b), 'lo zoom annullato dal filo è ancora ricordato').toBe(100);
});
