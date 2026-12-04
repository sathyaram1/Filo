// Verifica #1805 giro 1 (#753): i riquadri vuoti ricevono il segnale «non tracciarmi» anche dal loro primo script.
import { test, expect } from '../../fixtures/electron.mjs';

const PAGINA = `<!doctype html><html><head><title>vuoti</title>
<script>window.__r = {};
addEventListener('message', (e) => { if (e.data && e.data.chi) window.__r[e.data.chi] = e.data.gpc; });</script>
</head><body>
<iframe srcdoc="&lt;script&gt;parent.postMessage({ chi: 'dentroSrcdoc', gpc: navigator.globalPrivacyControl }, '*')&lt;/script&gt;"></iframe>
<iframe></iframe>
<script>
  const d = window.frames[1].document; d.open();
  d.write('<script>parent.postMessage({ chi: \\'scrittoDalPadre\\', gpc: navigator.globalPrivacyControl }, \\'*\\')<\\/script>'); d.close();
  const f = document.createElement('iframe');
  f.srcdoc = '<script>parent.postMessage({ chi: \\'srcdocDaScript\\', gpc: navigator.globalPrivacyControl }, \\'*\\')<\\/script>';
  document.body.appendChild(f);
</script>
<p id="ok">ok</p></body></html>`;

test('r1 i riquadri vuoti leggono il segnale acceso dal loro primo script (srcdoc nell\'HTML, srcdoc da script, scritto dal padre)', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  await expect.poll(() => page.evaluate(() => Object.keys(window.__r).length), { timeout: 8000 }).toBe(3);
  expect(await page.evaluate(() => window.__r)).toEqual({ dentroSrcdoc: true, srcdocDaScript: true, scrittoDalPadre: true });
});
