// #3423.1 giro 5: esplorazione, stampa le misure (esce nel commit della critica).
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sito(lavora) {
  const s = { ricevuti: [] };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { s.ricevuti.push(req.url.slice(6)); res.end('ok'); return; }
    if (!req.url.startsWith('/arrivo')) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><title>arrivo</title><script>addEventListener("mousedown", (e) => { fetch("/clic?dato"+Math.round(e.timeStamp)+"avuto"+Math.round(performance.now())); }, true)</script>'
      + `<body><h1>Benvenuto</h1><script>setTimeout(() => { const fine = performance.now() + ${lavora}; while (performance.now() < fine); }, 1000)</script>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  s.chiudi = async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); };
  return s;
}

test('esplora clic vero su pagina che si vede e lavora', async ({ app, openTab, testServer }) => {
  test.setTimeout(180000);
  for (const lavora of [0, 600, 1500, 2500]) for (let k = 0; k < 3; k++) {
    const s = await sito(lavora);
    try {
      await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya']));
      await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
      await app.evaluate(async ({ BrowserWindow }, lavora) => {
        const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
        const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
        const pausa = (n) => new Promise((ok) => setTimeout(ok, n));
        const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 300, y: 300, button: 'left', clickCount: 1 }); await pausa(15); } };
        const arrivo = new Promise((ok) => wc.once('did-navigate', ok));
        await clic(); await arrivo;
        await pausa(1300);
        await clic();
        await pausa(lavora + 300);
        await wc.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }]);
      }, lavora);
      console.log(`@@ lavora ${lavora}: dizionario=${JSON.stringify(await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null)))} ${s.ricevuti}`);
    } finally { await s.chiudi(); }
  }
  expect(1).toBe(1);
});
