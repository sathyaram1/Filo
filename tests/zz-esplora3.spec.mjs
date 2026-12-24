import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

for (const ritardo of [0, 1200]) test(`riquadro scritto dopo ${ritardo}`, async ({ app, openTab, testServer }) => {
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write(`<!doctype html><title>x</title>${' '.repeat(5000)}<body style="margin:0"><script>setTimeout(()=>{const f=document.createElement('iframe');f.style="border:0;width:100vw;height:100vh";document.body.append(f);f.contentDocument.body.innerHTML='<p>testo</p>'},${ritardo})</script>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://sito-pubblico.test:${server.address().port}/`;
  await testServer.openReady(openTab, `<a href="${url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
  const r = await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    const log = [];
    wc.on('console-message', (e) => { if (/^ZZ/.test(e.message)) log.push(e.message); });
    const pausa = (n) => new Promise((ok) => setTimeout(ok, n));
    const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); } };
    const arrivo = new Promise((ok) => wc.once('did-navigate', ok));
    await clic(); await arrivo; await pausa(1600);
    await clic(); await pausa(300); await clic(); await pausa(400);
    return { log, g: wc._filoGestoAlle };
  });
  console.log(ritardo, JSON.stringify(r, null, 1));
  server.closeAllConnections?.(); server.close();
  expect(r.g).toBeTruthy();
});
