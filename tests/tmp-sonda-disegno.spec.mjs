import { test } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

for (const dopo of [300, 600, 900, 1300, 2000, 3000]) {
  test(`sonda ${dopo}`, async ({ app, openTab, testServer }) => {
    let ricevuti = 0;
    const server = createServer((req, res) => {
      if (req.url.startsWith('/clic')) { ricevuti++; res.end('ok'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title><script>addEventListener("mousedown",()=>fetch("/clic"),true)</script>' + ' '.repeat(4096));
      setTimeout(() => res.end('<body style="margin:0;background:#00f">nuova</body>'), 5000);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
    await testServer.openReady(openTab, `<a href="${url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    await app.evaluate(async ({ BrowserWindow }, dopo) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await new Promise((r) => setTimeout(r, 15)); } };
      const arrivo = new Promise((r) => wc.once('did-navigate', r));
      await clic();
      await arrivo;
      await new Promise((r) => setTimeout(r, dopo));
      await clic();
      await new Promise((r) => setTimeout(r, 300));
    }, dopo);
    console.log('SONDA', dopo, 'ricevuti', ricevuti);
    server.closeAllConnections?.(); server.close();
  });
}
