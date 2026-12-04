// Verifica #1805 giro 1 (#753): i riquadri vuoti scritti nell'HTML ricevono il segnale anche raggiunti per indice;
// il primo script della pagina lo legge acceso a ogni caricamento.
import { test, expect } from '../../fixtures/electron.mjs';

const PAGINA = `<!doctype html><html><head><title>vuoti</title>
<script>window.__testa = navigator.globalPrivacyControl; window.__r = {};
addEventListener('message', (e) => { if (e.data && e.data.chi) window.__r[e.data.chi] = e.data.gpc; });</script>
</head><body>
<iframe></iframe>
<iframe srcdoc="&lt;p&gt;s&lt;/p&gt;"></iframe>
<iframe srcdoc="&lt;script&gt;parent.postMessage({ chi: 'dentroSrcdoc', gpc: navigator.globalPrivacyControl }, '*')&lt;/script&gt;"></iframe>
<script>
  window.__r.vuotoIndice = window.frames[0].navigator.globalPrivacyControl;
  window.__r.srcdocIndice = window.frames[1].navigator.globalPrivacyControl;
  window.__r.srcdocElemento = document.querySelectorAll('iframe')[1].contentWindow.navigator.globalPrivacyControl;
</script>
<p id="ok">ok</p></body></html>`;

test('riquadri vuoti scritti nell\'HTML: segnale acceso per indice, per elemento e dentro il loro script', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await expect.poll(() => page.evaluate(() => 'dentroSrcdoc' in window.__r), { timeout: 8000 }).toBe(true);
  const r = await page.evaluate(() => ({ testa: window.__testa, ...window.__r }));
  const dopo = await page.evaluate(() => ({
    srcdocDopo: window.frames[1].navigator.globalPrivacyControl,
    vuotoDopo: window.frames[0].navigator.globalPrivacyControl,
  }));
  expect({ ...r, ...dopo }).toEqual({
    testa: true, vuotoIndice: true, srcdocIndice: true, srcdocElemento: true, dentroSrcdoc: true,
    srcdocDopo: true, vuotoDopo: true,
  });
});

test('il primo script della pagina legge il segnale acceso a ogni caricamento (40 ricariche)', async ({ openTab, testServer }) => {
  test.setTimeout(180_000);
  const url = testServer.html('<!doctype html><html><head><script>window.__t = navigator.globalPrivacyControl;</script></head><body><p id="ok">ok</p></body></html>');
  const page = await openTab(url);
  await page.waitForSelector('#ok');
  const spenti = [];
  for (let i = 0; i < 40; i++) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#ok');
    const v = await page.evaluate(() => window.__t);
    if (v !== true) spenti.push(`${i}:${String(v)}`);
  }
  expect(spenti).toEqual([]);
});
