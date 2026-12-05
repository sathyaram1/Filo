// Verifica #1812 giro 6: esplorazione delle letture (si cancella prima della critica).

import { test, expect } from '../../fixtures/electron.mjs';

test('riquadri aggiunti dopo il caricamento: quante letture', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    const T = globalThis.SN_TESTO_PAGINA;
    globalThis.__letture = [];
    const leggi = T.leggi;
    T.leggi = (wc, limite, o) => { globalThis.__letture.push({ url: wc.getURL(), t: Date.now() }); return leggi(wc, limite, o); };
  });
  const figlio = testServer.html('<!doctype html><title>pub</title><p>pubblicità</p>', { pubblico: true });
  const url = testServer.html(`<!doctype html><title>Notizia</title><main><p>Il consiglio comunale ha approvato il bilancio.</p></main>
    <script>window.addEventListener('load', () => { for (let i = 0; i < 4; i++) setTimeout(() => { const f = document.createElement('iframe'); f.src = ${JSON.stringify(figlio)} + '?' + i; document.body.appendChild(f); }, 200 + i * 150); });</script>`, { pubblico: true });
  await openTab(url);
  await new Promise((r) => setTimeout(r, 1500));
  const n = await app.evaluate((_e, u) => globalThis.__letture.filter((l) => l.url === u).length, url);
  console.log('[esplora5] letture nei primi 1,5 s con 4 riquadri', n);
  await new Promise((r) => setTimeout(r, 2500));
  console.log('[esplora5] letture dopo 4 s', await app.evaluate((_e, u) => globalThis.__letture.filter((l) => l.url === u).length, url));
});
