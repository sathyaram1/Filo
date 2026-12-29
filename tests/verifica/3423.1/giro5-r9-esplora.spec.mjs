// #3423.1 giro 5: esplorazione, stampa le misure (esce nel commit della critica).
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sito() {
  const s = { ricevuti: [], aperte: 0 };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { s.ricevuti.push(req.url.slice(6)); res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { s.aperte++; res.end('aperta'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (req.url.startsWith('/prima')) { res.end('<!doctype html><title>prima</title><a target="_blank" href="/arrivo" style="position:fixed;inset:0;background:#0f0">vai</a>'); return; }
    res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title><script>addEventListener("mousedown", () => { fetch("/clic?"+Math.round(performance.now())); window.open("/aperta"); }, true)</script>' + ' '.repeat(4096) + '<body>');
    setTimeout(() => res.end('<h1>nuova</h1>'), 6000);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.base = `http://sito-pubblico.test:${server.address().port}`;
  s.chiudi = async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); };
  return s;
}

test('esplora scheda nuova, tema scuro', async ({ app, openTab }) => {
  test.setTimeout(240000);
  await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'dark'; });
  await app.evaluate(() => globalThis.SN_STORAGE.setSettings?.({ theme: 'dark' }));
  for (const dopo of [500, 1000, 1500]) for (let k = 0; k < 5; k++) {
    const s = await sito();
    try {
      const p = await openTab(`${s.base}/prima`);
      await p.waitForTimeout(600);
      const r = await app.evaluate(async ({ BrowserWindow }, dopo) => {
        const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
        const attiva = () => w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
        const pausa = (n) => new Promise((ok) => setTimeout(ok, n));
        const clic = async (wc) => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); } };
        await clic(attiva());
        const t = Date.now();
        while (!attiva().getURL().includes('/arrivo') && Date.now() - t < 8000) await pausa(10);
        const t0 = Date.now();
        await pausa(dopo);
        const wc = attiva();
        await clic(wc);
        const b = (await wc.capturePage()).toBitmap();
        let n = 0; for (let i = 0; i < b.length; i += 4) if (Math.min(b[i], b[i + 1], b[i + 2]) < 250) n++;
        await pausa(500);
        return `colorati=${n} visibile per Filo=${wc._filoVuotaFinoA - t0} punto=${b[0]},${b[1]},${b[2]}`;
      }, dopo);
      console.log(`@@ ${dopo}: aperte=${s.aperte} ${r} eventi=${s.ricevuti}`);
    } finally { await s.chiudi(); }
  }
  expect(1).toBe(1);
});
