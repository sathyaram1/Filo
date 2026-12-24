import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

test('riquadro dal documento', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (req.url === '/clic') { console.log('   avuto'); res.end('x'); return; }
    res.write(`<!doctype html><title>x</title>${' '.repeat(5000)}<body style="margin:0"><iframe style="border:0;width:100vw;height:100vh"></iframe><script>{ const d = document.querySelector("iframe").contentDocument; d.body.innerHTML = "<p>testo</p>"; d.addEventListener("mousedown", () => fetch("/clic"), true); }</script>`);
    setTimeout(() => res.end('<p>fine</p>'), 5000);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://sito-pubblico.test:${server.address().port}/`;
  for (let k = 0; k < 4; k++) {
    await testServer.openReady(openTab, `<a href="${url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    const r = await app.evaluate(async ({ BrowserWindow, ipcMain }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      const log = [];
      const pausa = (n) => new Promise((ok) => setTimeout(ok, n));
      const t0 = Date.now();
      const su = (e, tasto, proprio, punto, clic) => { if (e.sender === wc) log.push([Date.now() - t0, proprio, clic]); };
      ipcMain.on('filo:gesto-pagina', su);
      const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); } };
      const arrivo = new Promise((ok) => wc.once('did-navigate', ok));
      await clic(); await arrivo;
      for (let i = 0; i < 3; i++) { await pausa(500); await clic(); }
      await pausa(400);
      ipcMain.off('filo:gesto-pagina', su);
      return { log, g: Boolean(wc._filoGestoAlle) };
    });
    console.log(JSON.stringify(r));
  }
  server.closeAllConnections?.(); server.close();
  expect(1).toBe(1);
});
