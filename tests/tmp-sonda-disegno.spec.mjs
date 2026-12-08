import { test } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

test('sonda', async ({ app, openTab, testServer }) => {
  const log = [];
  const t0 = Date.now();
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { log.push(`clic-ricevuto@${Date.now() - t0}`); res.end('ok'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title><script>addEventListener("mousedown",()=>fetch("/clic"),true)</script>' + ' '.repeat(4096));
    setTimeout(() => res.end('<body style="margin:0;background:#00f">nuova</body>'), 5000);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  await testServer.openReady(openTab, `<a href="${url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
  const righe = await app.evaluate(async ({ BrowserWindow, ipcMain }, t0) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    const out = [];
    const ev = (n) => () => out.push(`${n}@${Date.now() - t0}`);
    wc.once('did-navigate', ev('did-navigate'));
    wc.once('dom-ready', ev('dom-ready'));
    wc.once('did-stop-loading', ev('did-stop-loading'));
    wc.on('input-event', (_e, i) => { if (i.type === 'mouseDown') out.push(`input-event@${Date.now() - t0}`); });
    const gp = () => out.push(`gesto-pagina@${Date.now() - t0}`);
    ipcMain.on('filo:gesto-pagina', gp);
    const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await new Promise((r) => setTimeout(r, 15)); } };
    await clic();
    await new Promise((r) => setTimeout(r, 450));
    await clic();
    await new Promise((r) => setTimeout(r, 1500));
    await clic();
    await new Promise((r) => setTimeout(r, 4000));
    ipcMain.removeListener('filo:gesto-pagina', gp);
    return out.join(' ');
  }, t0);
  console.log('SONDA', righe, log.join(' '));
  server.closeAllConnections?.(); server.close();
});
