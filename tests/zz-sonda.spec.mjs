import { createServer } from 'node:http';
import { test } from './fixtures/electron.mjs';

test('sonda', async ({ app, openTab, testServer }) => {
  test.setTimeout(400000);
  for (let g = 0; g < 12; g++) {
    const server = createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.write(`<!doctype html><meta charset="utf-8"><title>x</title><script>
        window.__r=[];new PerformanceObserver((l)=>{for(const p of l.getEntries())__r.push('VOCE '+p.name+Math.round(p.startTime)+' alle '+Math.round(performance.now()))}).observe({type:'paint',buffered:true});
        requestAnimationFrame(function f(){__r.length<40&&__r.push('raf'+Math.round(performance.now()));if(performance.now()<700)requestAnimationFrame(f)});
        for(const e of ['pointerdown'])addEventListener(e,()=>__r.push(e+Math.round(performance.now())+' '+document.visibilityState+' '+performance.getEntriesByType('paint').map(p=>p.name+Math.round(p.startTime))),true)</script>` + ' '.repeat(4096));
      setTimeout(() => res.end('<body style="margin:0;background:#00f;color:#fff;font-size:60px">nuova</body>'), 200);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://sito-pubblico.test:${server.address().port}/`;
    await testServer.openReady(openTab, `<a href="${url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    const out = await app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
      const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); } };
      const prima = await wc.executeJavaScript('Math.round(performance.now())+" "+JSON.stringify(performance.getEntriesByType("paint").map(p=>p.name+Math.round(p.startTime)))');
      const arrivo = new Promise((r) => wc.once('did-navigate', r));
      const caricata = new Promise((r) => wc.once('did-stop-loading', r));
      await clic(); await arrivo; await caricata; await pausa(800);
      const vero1 = wc._filoGestoVeroAlle;
      await clic(); await pausa(200);
      const stato = [wc._filoSenzaRicevuta, wc._filoClicSulVuoto, wc._filoGestoAlle ? Date.now() - wc._filoGestoAlle : 0, vero1];
      await pausa(1500);
      const r = await wc.executeJavaScript('JSON.stringify(window.__r)');
      return { prima, stato, r };
    });
    console.log(g, JSON.stringify(out));
    server.closeAllConnections(); server.close();
  }
});
