import { test } from './fixtures/electron.mjs';

test('esperimento', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const p = testServer.originPubblico;
  const normale = testServer.html('<body>ciao<input value="4111 1111 1111 1111"></body>', { pubblico: true });
  const xfo = testServer.html('<body>no</body>', { pubblico: true, headers: { 'X-Frame-Options': 'DENY' } });
  const piantato = testServer.html('<body>piantato<script>setTimeout(() => { for (;;); }, 1500)</script></body>', { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><body>
    <iframe name="normale" src="${normale}"></iframe>
    <iframe name="xfo" src="${xfo}"></iframe>
    <iframe name="rifiutata" src="http://127.0.0.1:9/x"></iframe>
    <iframe name="risolta" src="http://nonesiste.test/x"></iframe>
    <iframe name="sandbox" sandbox src="${normale}"></iframe>
    <iframe name="sandboxs" sandbox="allow-scripts" src="${normale}"></iframe>
    <iframe name="dati" src="data:text/html,<b>ciao"></iframe>
    <iframe name="vuoto"></iframe>
    <iframe name="srcdocsb" sandbox srcdoc="ciao"></iframe>
  </body>`);
  await page.waitForTimeout(4000);
  const prova = () => app.evaluate(async ({ webContents }, o) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL().startsWith('http://127') || w.getURL().startsWith(o));
    return Promise.all(wc.mainFrame.framesInSubtree.map(async (f) => {
      const t = Date.now();
      const r = await Promise.race([f.executeJavaScript('document.body.innerText.slice(0,40)').catch((e) => 'ERR ' + e.message), new Promise((ok) => setTimeout(() => ok('TIMEOUT'), 2000))]);
      return [f.name, f.url, f.origin, f.processId, r, Date.now() - t];
    }));
  }, p);
  for (const r of await prova()) console.log(JSON.stringify(r));
  await page.evaluate((u) => { const f = document.createElement('iframe'); f.name = 'piantato'; f.src = u; document.body.append(f); }, piantato.replace('sito-pubblico.test', 'blocked.test'));
  await page.waitForTimeout(3500);
  console.log('---');
  for (const r of await prova()) console.log(JSON.stringify(r));
});
