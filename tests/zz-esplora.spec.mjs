import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

const OCCUPA = (ms) => `{const f=performance.now()+${ms};while(performance.now()<f);}`;
const MONTA = `document.body.insertAdjacentHTML('beforeend','<div style="position:fixed;inset:0;background:#00f;color:#fff;font-size:60px">nuova</div>');`;
const pacchetto = (dopo, ms) => ({ subito: `<body><div id="root"></div>${' '.repeat(5000)}`, dopo, fine: `<script>${OCCUPA(ms)}${MONTA}</script></body>` });
const TESTE = {
  'pacchetto a 100 per 700': [pacchetto(100, 700), [[250], [400], [550], [700]]],
  'pacchetto a 250 per 800': [pacchetto(250, 800), [[300], [400], [500], [700], [900]]],
  'pacchetto a 600 per 800': [pacchetto(600, 800), [[650], [800], [1000], [1300]]],
  'pacchetto a 600 per 800, senza corpo prima': [{ ...pacchetto(600, 800), subito: ' '.repeat(5000), fine: `<body>${pacchetto(600, 800).fine}` }, [[650], [800], [1000], [1300]]],
};

async function sito(v) {
  const log = [];
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { log.push(req.url); res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { log.push('FINESTRA'); res.end('aperta'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    const ascolto = '<!doctype html><meta charset="utf-8"><title>arrivo</title><script>addEventListener("mousedown",(e)=>{const s="/clic?dato="+Math.round(e.timeStamp)+"&avuto="+Math.round(performance.now());fetch(s);if(self.APRI)window.open("/aperta")},true)</script>';
    res.write(ascolto + (v.apri ? '<script>APRI=1</script>' : '') + v.subito);
    setTimeout(() => res.end(v.fine), v.dopo);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { log, url: `http://sito-pubblico.test:${server.address().port}/arrivo`, chiudi: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); } };
}

test('esplora', async ({ app, openTab, testServer }) => {
  test.setTimeout(600000);
  for (const [nome, [v0, serie]] of Object.entries(TESTE)) for (const apri of [false, true]) for (const tempi of serie) {
    const v = { ...v0, apri };
    const s = await sito(v);
    await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
    await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
    const esito = await app.evaluate(async ({ BrowserWindow }, tt) => {
      const { execFile } = process.mainModule.require('node:child_process');
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
      const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
      const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
      const wb = w.getContentBounds();
      const schermo = () => new Promise((r) => execFile('import', ['-window', 'root', '-crop', `1x1+${Math.round(wb.x + wb.width / 2)}+${Math.round(wb.y + wb.height * 0.7)}`, 'txt:-'], (e, o) => r(e ? String(e).slice(0, 90) : (String(o).match(/#[0-9A-F]{6}/i) || [o])[0])));
      const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); } };
      const prima = await schermo();
      const arrivo = new Promise((r) => wc.once('did-navigate', r));
      const t0 = Date.now();
      await clic(); await arrivo;
      const arr = Date.now() - t0;
      const colori = [];
      for (const t of tt) {
        const m = t0 + arr + t - Date.now(); if (m > 0) await pausa(m);
        const c = schermo(); await clic(); colori.push(await c);
      }
      const m = t0 + arr + 2200 - Date.now(); if (m > 0) await pausa(m);
      await wc.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }]);
      return { arr, prima, colori, finale: await schermo(), diz: await globalThis.SN_STORAGE.getRaw('sn_personal_dict', null) };
    }, tempi);
    console.log(`${esito.diz ? 'tiene ' : 'PASSA '} | ${nome} ${apri ? 'apre' : ''} | ${tempi} | ${esito.prima} > ${esito.colori.join(' ; ')} > ${esito.finale} | ${s.log.join(' ')} | arrivo ${esito.arr}`);
    await s.chiudi();
  }
  expect(1).toBe(1);
});
