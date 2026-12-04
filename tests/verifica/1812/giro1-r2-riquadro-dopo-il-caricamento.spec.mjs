// Verifica #1812, giro 1, rilievo 2: un riquadro caricato dopo la pagina rifà la lettura del testo.
import { test, expect } from '../../fixtures/electron.mjs';

test('r2 una pagina con un riquadro che arriva dopo il caricamento: il testo si legge una volta sola', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    const T = globalThis.SN_TESTO_PAGINA;
    globalThis.__letture = [];
    const leggi = T.leggi;
    T.leggi = (wc, limite) => { globalThis.__letture.push({ url: wc.getURL(), t: Date.now() }); return leggi(wc, limite); };
  });
  const dentro = testServer.html('<!doctype html><p>pubblicità</p>');
  const url = testServer.html(`<!doctype html><title>Con riquadro</title><main><p>Farina e lievito.</p></main>
    <script>addEventListener('load', () => setTimeout(() => { const f = document.createElement('iframe'); f.src = ${JSON.stringify(dentro)}; document.body.append(f); }, 300));</script>`);
  await openTab(url);
  const letture = () => app.evaluate((_e, u) => globalThis.__letture.filter((l) => l.url === u).length, url);
  await expect.poll(letture, { timeout: 8_000 }).toBeGreaterThan(0);
  // Prima del campione ritardato del blocco geografico (+2 s): una lettura sola.
  await new Promise((r) => setTimeout(r, 1500));
  expect(await letture()).toBe(1);
});
