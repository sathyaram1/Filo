// #3423.1 giro 3, rilievo 3: mentre una pagina lunga è coperta dal suo telo bianco di caricamento, il controllo «si vede
// qualcosa?» la ripercorre tutta e la tiene ferma per secondi. Il metro è la stessa pagina senza telo, sulla stessa macchina.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sito(html) {
  const server = createServer((req, res) => {
    if (!req.url.startsWith('/arrivo')) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><title>arrivo</title><script>{let p=performance.now();self.fermo=0;'
      + 'const g=()=>{const o=performance.now();fermo=Math.max(fermo,o-p);p=o;requestAnimationFrame(g)};requestAnimationFrame(g)}</script>' + html);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://sito-pubblico.test:${server.address().port}/arrivo`, chiudi: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); } };
}

const TELO = '<div style="position:fixed;inset:0;background:#fff;z-index:9"></div>';
const RIGHE = Array.from({ length: 20000 }, (_, i) => `<div class="r"><b>${i}</b> <span>testo della riga</span></div>`).join('');

test('r3 il telo bianco di caricamento non tiene ferma una pagina lunga più di quanto ci metta da scoperta', async ({ app, openTab, testServer }) => {
  test.setTimeout(400000);
  const mediana = async (html) => {
    const fermi = [];
    for (let i = 0; i < 3; i++) {
      const s = await sito(html);
      try {
        await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
        fermi.push(await app.evaluate(async ({ BrowserWindow }) => {
          const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
          const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
          const arrivo = new Promise((r) => wc.once('did-navigate', r));
          for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 });
          await arrivo;
          await new Promise((r) => setTimeout(r, 9000));
          return Math.round(await wc.executeJavaScript('self.fermo'));
        }));
      } finally { await s.chiudi(); }
    }
    return fermi.sort((a, b) => a - b)[1];
  };
  const scoperta = await mediana(`<body>${RIGHE}`);
  const coperta = await mediana(`<body>${TELO}${RIGHE}`);
  console.log('FERMA', JSON.stringify({ scoperta, coperta }));
  expect(coperta, `il fermo più lungo: ${coperta} ms col telo, ${scoperta} senza`).toBeLessThan(scoperta * 2 + 200);
});
