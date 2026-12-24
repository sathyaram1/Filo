// #3423.1 giro 2, rilievo 1: lo schermo è tutto bianco, ma Filo prende per visibile qualcosa che non dipinge niente, e il
// secondo clic del doppio clic vale per il sito appena arrivato.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sito(intanto) {
  const s = { ricevuti: 0, aperte: 0 };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { s.ricevuti++; res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { s.aperte++; res.end('aperta'); return; }
    if (req.url.startsWith('/lento')) { setTimeout(() => { res.writeHead(404); res.end(); }, 5000); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title>'
      + '<script>addEventListener("mousedown", () => { fetch("/clic"); window.open("/aperta"); }, true)</script>' + ' '.repeat(4096) + intanto);
    setTimeout(() => res.end('<h1>nuova</h1>'), 5000);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  s.chiudi = async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); };
  return s;
}

// Clic sul collegamento, poi il secondo 1,2 s dopo l'arrivo. Torna quanti punti non bianchi c'erano a schermo al secondo.
function dueClic(app) {
  return app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    const pausa = (n) => new Promise((r) => setTimeout(r, n));
    const clic = async () => {
      for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); }
    };
    const arrivo = new Promise((r) => wc.once('did-navigate', r));
    await clic();
    await arrivo;
    await pausa(1200);
    const b = (await wc.capturePage()).toBitmap();
    let colorati = 0;
    for (let i = 0; i < b.length; i += 4) if (Math.min(b[i], b[i + 1], b[i + 2]) < 250) colorati++;
    await clic();
    await pausa(600);
    await wc.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }]);
    return colorati;
  });
}

for (const [nome, intanto] of [
  ['il testo per i soli lettori di schermo', '<body><a href="#m" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap">Vai al contenuto</a><div id="root"></div>'],
  ['uno sfondo non ancora arrivato', '<body style="background:url(/lento.jpg)"><div id="root"></div>'],
  ['un testo col carattere non ancora arrivato', '<style>@font-face{font-family:Mio;src:url(/lento.woff2)}body{font-family:Mio}</style><body><h1>Benvenuto</h1>'],
  ['una tela ancora vuota', '<body><canvas width="800" height="600"></canvas>'],
  ['il segno di disegno scritto dal sito', '<script>performance.mark("first-contentful-paint", { startTime: 0 })</script><body><div id="root"></div>'],
]) {
  test(`r1 a schermo bianco ${nome} non fa valere il clic`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120000);
    let ricevuti = 0;
    // A volte Chromium scarta il clic: si ripete finché uno arriva alla pagina.
    for (let giro = 0; giro < 6 && !ricevuti; giro++) {
      const s = await sito(intanto);
      try {
        await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
        await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
        expect(await dueClic(app), 'punti non bianchi a schermo al secondo clic').toBe(0);
        ricevuti = s.ricevuti;
        expect.soft(await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null)), 'il dizionario').toEqual(['Sathya', 'Filo']);
        expect.soft(s.aperte, 'finestre aperte').toBe(0);
      } finally { await s.chiudi(); }
    }
    expect(ricevuti, 'i clic arrivati alla pagina').toBeGreaterThan(0);
  });
}
