// Verifica #1812 giro 3, rilievo 2: un avviso di blocco geografico scritto fuori dalla parte principale della pagina
// scatta anche quando l'articolo è lungo (su main scattava).

import { test, expect } from '../../fixtures/electron.mjs';

const LUNGO = Array.from({ length: 60 }, (_, i) => `<p>Paragrafo ${i}: il consiglio comunale ha discusso a lungo del bilancio, delle strade e delle scuole del quartiere.</p>`).join('');

test('r2 blocco geografico scritto fuori dalla parte principale, con un articolo lungo: scatta', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    globalThis.__geo = [];
    globalThis.SN_GEOBLOCK.onDetected((s) => globalThis.__geo.push(s));
  });
  const url = testServer.html(`<!doctype html><title>Il consiglio comunale</title>
    <header><nav>Home Cronaca Sport</nav></header>
    <div class="player"><p>This video is not available in your country</p></div>
    <main><h1>Il consiglio comunale</h1>${LUNGO}</main>`, { pubblico: true });
  await openTab(url);
  const segnali = () => app.evaluate((_e, u) => globalThis.__geo.filter((s) => s.url === u).length, url);
  await expect.poll(segnali, { timeout: 6_000 }).toBeGreaterThan(0);
});
