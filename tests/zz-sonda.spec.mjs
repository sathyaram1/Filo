import { createServer } from 'node:http';
import { test } from './fixtures/electron.mjs';

const CASI = {
  vuota: ['', '<body style="font-size:60px">nuova</body>'],
  sfondo: ['<body style="background:#00f">', 'nuova</body>'],
  trasparente: ['<body><a href="/x" style="opacity:0;position:fixed;inset:0">finto</a>', 'nuova</body>'],
  bianco: ['<body><div style="background:#fff;position:fixed;inset:0"></div>', 'nuova</body>'],
  testo: ['<body><p>ciao', 'nuova</body>'],
};
test('sonda', async ({ app, openTab, testServer }) => {
  test.setTimeout(200000);
  for (const [nome, [prima, dopo]] of Object.entries(CASI)) {
    const server = createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.write(`<!doctype html><meta charset="utf-8"><title>x</title><script>
        window.__r=[];for(const e of ['pointerdown','mousedown','contextmenu','pointermove'])addEventListener(e,()=>__r.push(e+Math.round(performance.now())+' '+performance.getEntriesByType('paint').map(p=>p.name+Math.round(p.startTime))),true)</script>` + ' '.repeat(4096) + prima);
      setTimeout(() => res.end(dopo), 3000);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://sito-pubblico.test:${server.address().port}/`;
    await testServer.openReady(openTab, `<a href="${url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    const out = await app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
      const ev = []; let t0 = Date.now();
      const emit = wc.emit;
      wc.emit = function (n, ...a) { if (!/input|mouse|cursor|ipc|console/.test(String(n))) ev.push(`${String(n)}@${Date.now() - t0}`); return emit.call(this, n, ...a); };
      const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); } };
      const arrivo = new Promise((r) => wc.once('did-navigate', r));
      await clic(); await arrivo; t0 = Date.now(); const clicAlle = [];
      const colori = [];
      for (let i = 0; i < 12; i++) {
        await pausa(300); clicAlle.push(Date.now() - t0); await clic();
        if (i % 3 === 0) { const im = await Promise.race([wc.capturePage({ x: 200, y: 200, width: 2, height: 2 }), pausa(500)]).catch(() => null); colori.push(im ? [...im.toBitmap().slice(0, 3)].join() : 'nulla'); }
      }
      await pausa(500);
      const r = await wc.executeJavaScript('JSON.stringify({r:window.__r,p:performance.getEntriesByType("paint").map(p=>p.name+Math.round(p.startTime))})');
      delete wc.emit;
      return { r, ev, clicAlle, colori };
    });
    console.log(nome, JSON.stringify(out, null, 1));
    server.closeAllConnections(); server.close();
  }
});
