// Verifica #2815, giro 1, rilievo 1: una scheda già aperta sullo stesso sito non segue lo zoom dato a un'altra,
// e poi ci salta al primo collegamento seguito. Una scheda letta al 100% deve restare coerente: o segue subito, o tiene il suo.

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

test('r1 la scheda già aperta sullo stesso sito non cambia zoom di colpo al primo collegamento', async ({ app, openTab, testServer }) => {
  const a = await testServer.openReady(openTab, pagina(1));
  const b = await testServer.openReady(openTab, pagina(2));
  expect(await percentOf(app, b)).toBe(100);

  await a.locator('h1').click();
  await a.keyboard.press('Control+=');
  await expect.poll(() => percentOf(app, a)).toBeGreaterThan(100);
  await a.waitForTimeout(800);
  const zoomDiB = await percentOf(app, b);

  // L'utente legge in b e segue un collegamento dello stesso sito: la dimensione che vedeva un attimo prima resta.
  await b.goto(testServer.html(pagina(3)));
  await b.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8000 });
  await b.waitForTimeout(800);
  expect(await percentOf(app, b), 'la scheda è saltata allo zoom dato a un\'altra scheda').toBe(zoomDiB);
});
