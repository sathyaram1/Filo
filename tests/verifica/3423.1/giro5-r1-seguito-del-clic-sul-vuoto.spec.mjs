// #3423.1 giro 5, rilievo 1: la pressione sulla pagina bianca è rifiutata, ma quello che la segue (il rilascio, il
// collegamento sotto il clic) vale se arriva quando i quattro secondi dell'attesa sono finiti.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sito(intanto, finisce = 9000) {
  const s = { ricevuti: 0, aperte: 0 };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { s.ricevuti++; res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { s.aperte++; res.end('aperta'); return; }
    if (!req.url.startsWith('/arrivo')) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title>'
      + '<script>for (const t of ["mousedown", "keydown"]) addEventListener(t, () => { fetch("/clic"); }, true)</script>' + ' '.repeat(4096) + intanto);
    setTimeout(() => res.end('<h1>nuova</h1>'), finisce);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  s.chiudi = async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); };
  return s;
}

// Clic sul collegamento, poi una pressione `dopo` ms dopo l'arrivo, tenuta `tieni` ms. Torna i punti non bianchi a schermo.
function dueGesti(app, { dopo, tieni, poi, come = 'left' }) {
  return app.evaluate(async ({ BrowserWindow }, { dopo, tieni, poi, come }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    const pausa = (n) => new Promise((r) => setTimeout(r, n));
    const clic = async (t, button = 'left') => {
      wc.sendInputEvent({ type: 'mouseDown', x: 80, y: 80, button, clickCount: 1 }); await pausa(t);
      wc.sendInputEvent({ type: 'mouseUp', x: 80, y: 80, button, clickCount: 1 });
    };
    // Un tasto tenuto: la pressione, poi le ripetizioni che manda la tastiera.
    const tenuto = async (t) => {
      wc.focus();
      for (let i = 0; i * 33 < t; i++) { wc.sendInputEvent({ type: 'keyDown', keyCode: 'Return', modifiers: i ? ['isAutoRepeat'] : [] }); await pausa(33); }
      wc.sendInputEvent({ type: 'keyUp', keyCode: 'Return' });
    };
    const dito = async (t) => {
      if (!wc.debugger.isAttached()) wc.debugger.attach('1.3');
      wc.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 80, y: 80 }] }).catch(() => {}); await pausa(t);
      wc.debugger.sendCommand('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }).catch(() => {});
    };
    const arrivo = new Promise((r) => wc.once('did-navigate', r));
    await clic(15);
    await arrivo;
    const t0 = Date.now();
    await pausa(1000);
    const b = (await wc.capturePage()).toBitmap();
    let colorati = 0;
    for (let i = 0; i < b.length; i += 4) if (Math.min(b[i], b[i + 1], b[i + 2]) < 250) colorati++;
    await pausa(Math.max(0, dopo - (Date.now() - t0)));
    await (come === 'invio' ? tenuto(tieni) : come === 'dito' ? dito(tieni) : clic(tieni, come));
    await pausa(poi);
    await wc.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }]);
    return colorati;
  }, { dopo, tieni, poi, come });
}

const LAVORA = (evento) => `<script>addEventListener("${evento}",()=>{const f=performance.now()+3500;while(performance.now()<f);},true)</script>`;
const FINTO = '<a href="/aperta" target="_blank" style="position:fixed;inset:0;outline:0" autofocus></a>';

for (const [titolo, intanto, gesto, finisce] of [
  ['r1 premuto prima dei quattro secondi e rilasciato dopo, a schermo ancora bianco, non cancella il dizionario', '<body><div id="root"></div>', { dopo: 3800, tieni: 350, poi: 400 }],
  ['r1 il collegamento invisibile sotto il clic non si apre se il sito lavora dentro il rilascio', `<body style="margin:0">${FINTO}${LAVORA('mouseup')}`, { dopo: 1200, tieni: 15, poi: 5000 }],
  ['r1 il menu del tasto destro premuto sul vuoto non conta se il sito lavora dentro la pressione', `<body>${LAVORA('mousedown')}`, { dopo: 1200, tieni: 15, poi: 4500, come: 'right' }],
  ['r1 un Invio tenuto dal vuoto fin oltre i quattro secondi non conta', '<body><div id="root"></div>', { dopo: 3500, tieni: 800, poi: 300, come: 'invio' }],
  ['r1 il dito appoggiato sul vuoto e alzato appena la pagina disegna non conta', '<body><script>setTimeout(() => { document.body.innerHTML = "<h1>nuova</h1>"; }, 1400)</script>', { dopo: 1150, tieni: 450, poi: 500, come: 'dito' }],
]) {
  test(titolo, async ({ app, openTab, testServer }) => {
    test.setTimeout(120000);
    let ricevuti = 0;
    for (let giro = 0; giro < 5 && !ricevuti; giro++) {
      const s = await sito(intanto, finisce);
      try {
        await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
        await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
        expect(await dueGesti(app, gesto), 'punti non bianchi a schermo').toBe(0);
        ricevuti = s.ricevuti;
        expect.soft(await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null)), 'il dizionario').toEqual(['Sathya', 'Filo']);
        expect.soft(s.aperte, 'finestre aperte').toBe(0);
      } finally { await s.chiudi(); }
    }
    expect(ricevuti, 'i gesti arrivati alla pagina').toBeGreaterThan(0);
  });
}
