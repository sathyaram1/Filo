import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

const OCCUPA = (ms) => `{const f=performance.now()+${ms};while(performance.now()<f);}`;
const MONTA = `document.body.insertAdjacentHTML('beforeend','<div style="position:fixed;inset:0;background:#00f;color:#fff;font-size:60px">nuova</div>');`;
const TESTE = {
  'script in testa che occupa': { subito: `<script>${OCCUPA(2500)}</script>`, dopo: 5000, fine: '<body style="margin:0;background:#00f;color:#fff">nuova</body>', insieme: true },
  'doppio fotogramma poi occupa e monta': { subito: `<body><div id="root"></div><script>requestAnimationFrame(()=>requestAnimationFrame(()=>{${OCCUPA(2500)}${MONTA}}))</script>`, fine: '</body>', insieme: true },
  'occupa in timer e monta': { subito: `<body><div id="root"></div><script>setTimeout(()=>{${OCCUPA(2500)}${MONTA}},60)</script>`, fine: '</body>', insieme: true },
  'dopo 600 occupa e monta': { subito: `<body><div id="root"></div><script>setTimeout(()=>{${OCCUPA(1900)}${MONTA}},600)</script>`, fine: '</body>', insieme: true },
  'pacchetto in fondo al corpo': { subito: `<body><div id="root"></div>${' '.repeat(5000)}`, dopo: 600, fine: `<script>${OCCUPA(1900)}${MONTA}</script></body>` },
  'foglio di stile lento e corpo pieno': { subito: `<link rel="stylesheet" href="/lento.css"><body style="background:#00f"><p>testo</p>`, dopo: 2500, fine: '</body>' },
};

async function sito(v) {
  const log = [];
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { log.push(req.url); res.end('ok'); return; }
    if (req.url.startsWith('/lento.css')) { setTimeout(() => { res.writeHead(200, { 'Content-Type': 'text/css' }); res.end('p{color:#fff}'); }, 2500); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    const ascolto = '<!doctype html><meta charset="utf-8"><title>arrivo</title><script>const nato=Date.now();addEventListener("mousedown",(e)=>{const s="/clic?dato="+Math.round(e.timeStamp)+"&avuto="+Math.round(performance.now());fetch(s)},true)</script>';
    if (v.insieme) { res.end(ascolto + v.subito + v.fine); return; }
    res.write(ascolto + v.subito);
    setTimeout(() => res.end(v.fine), v.dopo);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { log, url: `http://sito-pubblico.test:${server.address().port}/arrivo`, chiudi: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); } };
}

test('esplora', async ({ app, openTab, testServer }) => {
  test.setTimeout(600000);
  for (const [nome, v] of Object.entries(TESTE)) for (const tempi of [[500], [800], [1500], [500, 800, 1500]]) {
    const s = await sito(v);
    await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
    await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    const esito = await app.evaluate(async ({ BrowserWindow, desktopCapturer, screen }, tt) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
      const schermo = async () => {
        try {
          const d = screen.getPrimaryDisplay().size;
          const [f] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: d });
          const b = f.thumbnail.toBitmap(); const sz = f.thumbnail.getSize();
          const wb = w.getContentBounds();
          const x = Math.round(wb.x + wb.width / 2); const y = Math.round(wb.y + wb.height * 0.7);
          const i = (y * sz.width + x) * 4; return `${b[i + 2]},${b[i + 1]},${b[i]}`;
        } catch (e) { return String(e).slice(0, 80); }
      };
      const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); } };
      const arrivo = new Promise((r) => wc.once('did-navigate', r));
      const t0 = Date.now();
      await clic(); await arrivo;
      const arr = Date.now() - t0;
      const colori = [];
      for (const t of tt) {
        const m = t0 + arr + t - Date.now(); if (m > 0) await pausa(m);
        const c = schermo(); await clic(); colori.push(await c);
      }
      const m = t0 + arr + 3100 - Date.now(); if (m > 0) await pausa(m);
      const r = await wc.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }]);
      return { arr, colori, finale: await schermo(), r, diz: await globalThis.SN_STORAGE.getRaw('sn_personal_dict', null) };
    }, tempi);
    console.log(`${esito.diz ? 'tiene ' : 'PASSA '} | ${nome} | ${tempi} | colori ${esito.colori.join(' ; ')} -> ${esito.finale} | ${s.log.join(' ')} | arrivo ${esito.arr}`);
    await s.chiudi();
  }
  expect(1).toBe(1);
});
