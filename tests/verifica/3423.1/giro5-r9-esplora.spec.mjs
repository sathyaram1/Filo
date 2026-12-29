// #3423.1 giro 5: esplorazione, stampa le misure (esce nel commit della critica).
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const lavora = (evento, ms) => `<script>addEventListener("${evento}",()=>{const f=performance.now()+${ms};while(performance.now()<f);},true)</script>`;
const T = '<body style="margin:0">';

async function sito({ intanto = '', dopo = 12000, fine = '<h1>nuova</h1>', apri = 'niente', testa = '' }) {
  const s = { ricevuti: [], aperte: 0 };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { s.ricevuti.push(req.url.slice(6)); res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { s.aperte++; res.end('aperta'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (req.url.startsWith('/prima')) {
      const blank = req.url.includes('blank') ? 'target="_blank"' : '';
      res.end(`<!doctype html><title>prima</title><a ${blank} href="/arrivo" style="position:fixed;inset:0;background:#0f0">vai</a>`); return;
    }
    res.write(`<!doctype html><meta charset="utf-8"><title>arrivo</title>${testa}
      <script>for (const t of ["mousedown", "mouseup", "click", "touchstart", "touchend"]) addEventListener(t, () => { fetch("/clic?"+t+Math.round(performance.now())); if (t === ${JSON.stringify(apri)}) window.open("/aperta"); }, true)</script>` + ' '.repeat(4096) + intanto);
    setTimeout(() => res.end(fine), dopo);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.base = `http://sito-pubblico.test:${server.address().port}`;
  s.chiudi = async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); };
  return s;
}

const CASI = {
  'doppio clic, il sito lavora 3s dentro la pressione, cancella': [{ intanto: `${T}${lavora('mousedown', 3000)}` }, { dopo: 1200, poi: 3300 }],
  'doppio clic, il sito lavora 3s dentro la pressione, finestra al click': [{ intanto: `${T}${lavora('mousedown', 3000)}`, apri: 'click' }, { dopo: 1200, poi: 3300 }],
  'doppio clic, il sito lavora 3s dentro il rilascio, cancella': [{ intanto: `${T}${lavora('mouseup', 3000)}` }, { dopo: 1200, poi: 3300 }],
  'stesso sito, doppio clic a 600ms': [{ intanto: T, apri: 'mousedown' }, { dopo: 600, poi: 600, stesso: true }],
  'stesso sito, doppio clic a 1200ms': [{ intanto: T, apri: 'mousedown' }, { dopo: 1200, poi: 600, stesso: true }],
  'scheda nuova da target=_blank, doppio clic a 600ms': [{ intanto: T, apri: 'mousedown' }, { dopo: 600, poi: 600, blank: true }],
  'scheda nuova da target=_blank, doppio clic a 1200ms': [{ intanto: T, apri: 'mousedown' }, { dopo: 1200, poi: 600, blank: true }],
  'dito giù sul vuoto, disegna, dito su': [{ intanto: T, dopo: 1000, apri: 'touchend' }, { dopo: 850, tieni: 350, poi: 600, dito: true }],
  'dito ben prima del disegno, su dopo': [{ intanto: T, dopo: 1100, apri: 'touchend' }, { dopo: 700, tieni: 440, poi: 600, dito: true }],
  'dito poco prima del disegno, su dopo': [{ intanto: T, dopo: 1100, apri: 'touchend' }, { dopo: 850, tieni: 440, poi: 600, dito: true }],
  'scrive da sé, clic visto': [{ intanto: '<body><script>setTimeout(() => { fetch("/clic?disegno"+Math.round(performance.now())); document.body.innerHTML = "<h1>nuova</h1>"; }, 1400)</script>', apri: 'mousedown' }, { dopo: 1600, tieni: 15, poi: 600 }],
  'scrive da sé, dito visto': [{ intanto: '<body><script>setTimeout(() => { fetch("/clic?disegno"+Math.round(performance.now())); document.body.innerHTML = "<h1>nuova</h1>"; }, 1400)</script>', apri: 'touchend' }, { dopo: 1150, tieni: 450, poi: 600, dito: true }],
  'sola cancellazione, clic a pagina ancora in arrivo': [{ intanto: '<body><script>setTimeout(() => { fetch("/clic?disegno"+Math.round(performance.now())); document.body.innerHTML = "<h1>nuova</h1>"; }, 700)</script>' }, { dopo: 1800, tieni: 15, poi: 600 }],
  'sola cancellazione, clic a pagina arrivata': [{ intanto: T, dopo: 700 }, { dopo: 1800, tieni: 15, poi: 600 }],
  'sola cancellazione, dito a pagina ancora in arrivo': [{ intanto: '<body><script>setTimeout(() => { fetch("/clic?disegno"+Math.round(performance.now())); document.body.innerHTML = "<h1>nuova</h1>"; }, 700)</script>' }, { dopo: 1800, tieni: 100, poi: 600, dito: true }],
  'fine presto: lavora dentro la pressione': [{ intanto: `${T}${lavora('mousedown', 3500)}`, dopo: 5000, fine: '' }, { dopo: 1200, poi: 4500 }],
  'fine presto: lavora dentro il rilascio': [{ intanto: `${T}${lavora('mouseup', 3500)}`, dopo: 5000, fine: '' }, { dopo: 1200, poi: 4500 }],
  'fine presto: lavora un po\' dentro la pressione': [{ intanto: `${T}${lavora('mousedown', 1500)}`, dopo: 3000, fine: '' }, { dopo: 1200, poi: 2500 }],
  'fine presto: clic vero in arrivo': [{ intanto: '<body><h1>c</h1>', dopo: 3000 }, { dopo: 1800, tieni: 15, poi: 2000 }],
  'dito sul vuoto': [{ intanto: T, apri: 'touchend' }, { dopo: 1000, tieni: 30, poi: 600, dito: true }],
};

for (const [nome, [o, g]] of Object.entries(CASI)) {
  test(`esplora ${nome}`, async ({ app, openTab }) => {
    test.setTimeout(180000);
    for (let k = 0; k < 4; k++) {
      const s = await sito(o);
      try {
        await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya']));
        const da = g.stesso || g.blank ? s.base : s.base.replace('sito-pubblico.test', '127.0.0.1');
        const p = await openTab(`${da}/prima${g.blank ? 'blank' : ''}`);
        await p.waitForTimeout(700);
        if (!g.stesso && !g.blank) await p.evaluate((u) => { document.querySelector('a').href = u; }, `${s.base}/arrivo`);
        const r = await app.evaluate(async ({ BrowserWindow }, { dopo, tieni = 15, poi, dito }) => {
          const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
          const attiva = () => w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
          const pausa = (n) => new Promise((ok) => setTimeout(ok, n));
          const clic = async (wc, t) => {
            wc.sendInputEvent({ type: 'mouseDown', x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(t);
            wc.sendInputEvent({ type: 'mouseUp', x: 80, y: 80, button: 'left', clickCount: 1 });
          };
          await clic(attiva(), 15);
          const t = Date.now();
          while (!attiva().getURL().includes('/arrivo') && Date.now() - t < 8000) await pausa(10);
          await pausa(dopo);
          const wc = attiva();
          const b = (await wc.capturePage()).toBitmap();
          let n = 0; for (let i = 0; i < b.length; i += 4) if (Math.min(b[i], b[i + 1], b[i + 2]) < 250) n++;
          if (dito) {
            if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
            wc.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 80, y: 80 }] }).catch(() => {});
            await pausa(tieni);
            wc.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }).catch(() => {});
          } else await clic(wc, tieni);
          await pausa(poi);
          await Promise.race([pausa(3000), wc.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }])]);
          return `${wc.getURL().slice(-8)} colorati=${n}`;
        }, g);
        const diz = await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null));
        console.log(`@@ ${nome}: ${r} aperte=${s.aperte} dizionario=${JSON.stringify(diz)} eventi=${s.ricevuti}`);
      } finally { await s.chiudi(); }
    }
    expect(1).toBe(1);
  });
}
