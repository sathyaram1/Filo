import { test } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

test('tasti e attesa finita', async ({ app, openTab, testServer }) => {
  test.setTimeout(300000);
  for (const [nome, lavoro, input] of [['invio', 0, 'tasto'], ['invio in fila', 1500, 'tasto'], ['clic in fila oltre 4 s', 5200, 'clic'], ['clic in fila oltre 4 s bis', 5200, 'clic']]) {
    const s = { ricevuti: [], aperte: 0 };
    const server = createServer((req, res) => {
      if (req.url.startsWith('/clic')) { s.ricevuti.push(req.url); res.end('ok'); return; }
      if (req.url.startsWith('/aperta')) { s.aperte++; res.end('aperta'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title><script>for (const t of ["mousedown","keydown"]) addEventListener(t, (e) => { fetch("/clic?" + t + Math.round(e.timeStamp) + "/" + Math.round(performance.now())); window.open("/aperta"); }, true)</script>' + ' '.repeat(4096) + '<body><div id="root"></div>');
      setTimeout(() => res.end(`<script>{ const f = performance.now() + ${lavoro}; while (performance.now() < f); } document.getElementById("root").innerHTML = "<h1>nuova</h1>"</script>`), lavoro ? 300 : 5000);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
    await testServer.openReady(openTab, `<a href="http://sito-pubblico.test:${server.address().port}/arrivo" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    await app.evaluate(async ({ BrowserWindow }, { q, ms }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      const pausa = (n) => new Promise((r) => setTimeout(r, n));
      const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); } };
      const arrivo = new Promise((r) => wc.once('did-navigate', r));
      await clic(); await arrivo; await pausa(1000);
      if (q === 'tasto') { wc.focus(); for (const type of ['keyDown', 'char', 'keyUp']) { wc.sendInputEvent({ type, keyCode: 'Return' }); await pausa(15); } } else await clic();
      await pausa(ms + 700);
      await wc.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }]);
    }, { q: input, ms: lavoro });
    const diz = await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));
    console.log(`ESITO ${nome}: ricevuti=${s.ricevuti} aperte=${s.aperte} cancellato=${diz === null}`);
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});
