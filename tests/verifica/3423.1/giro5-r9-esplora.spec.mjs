// #3423.1 giro 5: esplorazione, stampa le misure (esce nel commit della critica).
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sito() {
  const s = { ricevuti: [], aperte: 0 };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { s.ricevuti.push(req.url.slice(6)); res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { s.aperte++; res.end('aperta'); return; }
    if (!req.url.startsWith('/arrivo')) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title><script>addEventListener("mousedown", (e) => { fetch("/clic?"+Math.round(e.timeStamp)); window.open("/aperta"); }, true)</script>' + ' '.repeat(4096)
      + '<body><h1>Benvenuto</h1><script>requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { fetch("/clic?lavora"+Math.round(performance.now())); const fine = performance.now() + 2500; while (performance.now() < fine); })))</script>');
    setTimeout(() => res.end(''), 5000);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  s.chiudi = async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); };
  return s;
}

for (const dopo of [500, 800, 1200]) test(`esplora clic vero su pagina che lavora, a ${dopo}`, async ({ app, openTab, testServer }) => {
  test.setTimeout(180000);
  for (let k = 0; k < 6; k++) {
    const s = await sito();
    try {
      await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
      const r = await app.evaluate(async ({ BrowserWindow }, dopo) => {
        const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
        const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
        const pausa = (n) => new Promise((ok) => setTimeout(ok, n));
        const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 300, y: 300, button: 'left', clickCount: 1 }); await pausa(15); } };
        const arrivo = new Promise((ok) => wc.once('did-navigate', ok));
        await clic(); await arrivo;
        const t0 = Date.now();
        await pausa(dopo - 100);
        const chiesta = Date.now() - t0;
        const b = (await wc.capturePage()).toBitmap();
        const avuta = Date.now() - t0;
        let n = 0; for (let i = 0; i < b.length; i += 4) if (Math.min(b[i], b[i + 1], b[i + 2]) < 250) n++;
        await pausa(Math.max(0, dopo - (Date.now() - t0)));
        const clicA = Date.now();
        await clic();
        const vuota = wc._filoVuotaFinoA;
        await pausa(4000);
        return `foto chiesta ${chiesta} avuta ${avuta} colorati=${n} clic=${clicA - t0} visibile per Filo=${vuota - t0}, poi ${wc._filoVuotaFinoA - t0}`;
      }, dopo);
      console.log(`@@ ${dopo}: aperte=${s.aperte} ${r} eventi=${s.ricevuti}`);
    } finally { await s.chiudi(); }
  }
  expect(1).toBe(1);
});
