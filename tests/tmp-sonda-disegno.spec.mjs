import { test } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

test('sonda', async ({ app, openTab, testServer }) => {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title>' + ' '.repeat(4096));
    setTimeout(() => res.end('<body style="margin:0;background:#00f">nuova</body>'), 7000);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  await testServer.openReady(openTab, `<a href="${url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
  const righe = await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    let commit = 0;
    wc.once('did-navigate', () => { commit = Date.now(); });
    for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 });
    const out = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 6500) {
      let c = '';
      try { const img = await wc.capturePage(); const s = img.getSize(); const b = img.crop({ x: 40, y: 40, width: 2, height: 2 }).toBitmap(); c = `${b[0]},${b[1]},${b[2]}/${s.width}`; } catch (e) { c = String(e.message).slice(0, 20); }
      out.push(`${commit ? Date.now() - commit : 'pre'}:${c}`);
      await new Promise((r) => setTimeout(r, 150));
    }
    return out.join(' ');
  });
  console.log('SONDA', righe);
  server.closeAllConnections?.(); server.close();
});
