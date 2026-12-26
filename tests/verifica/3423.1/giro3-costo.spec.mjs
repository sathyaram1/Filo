// #3423.1 giro 3 — quanto tiene ferma la pagina il controllo del disegno, su una pagina lunga coperta da un telo bianco.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sito(html) {
  const server = createServer((req, res) => {
    if (!req.url.startsWith('/arrivo')) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><title>arrivo</title><script>{let p=performance.now();self.buchi=[];'
      + 'const g=()=>{const o=performance.now();if(o-p>60)buchi.push([Math.round(p),Math.round(o-p)]);p=o;requestAnimationFrame(g)};requestAnimationFrame(g)}</script>' + html);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://sito-pubblico.test:${server.address().port}/arrivo`, chiudi: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); } };
}
const TELO = '<div style="position:fixed;inset:0;background:#fff;z-index:9"></div>';
const righe = (n) => Array.from({ length: n }, (_, i) => `<div class="r"><b>${i}</b> <span>testo della riga</span></div>`).join('');
const CASI = {
  'telo, 1000 righe': `<body>${TELO}${righe(1000)}`,
  'telo, 5000 righe': `<body>${TELO}${righe(5000)}`,
  'telo, 20000 righe': `<body>${TELO}${righe(20000)}`,
  'senza telo, 20000 righe': `<body>${righe(20000)}`,
  'bianco su bianco, 5000 righe': `<body><div style="color:#fff">${righe(5000)}</div>`,
};
test.describe.configure({ timeout: 400000 });
for (const [nome, html] of Object.entries(CASI)) {
  test(nome, async ({ app, openTab, testServer }) => {
    const esiti = [];
    for (let i = 0; i < 3; i++) {
      const s = await sito(html);
      try {
        await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
        const buchi = await app.evaluate(async ({ BrowserWindow }) => {
          const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
          const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
          const arrivo = new Promise((r) => wc.once('did-navigate', r));
          for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 });
          await arrivo;
          await new Promise((r) => setTimeout(r, 7500));
          return wc.executeJavaScript('self.buchi');
        });
        esiti.push(`tot ${buchi.reduce((a, b) => a + b[1], 0)} max ${Math.max(0, ...buchi.map((b) => b[1]))} ${JSON.stringify(buchi)}`);
      } finally { await s.chiudi(); }
    }
    for (const e of esiti) console.log('COSTO', nome, e);
    expect(esiti.length).toBe(3);
  });
}
