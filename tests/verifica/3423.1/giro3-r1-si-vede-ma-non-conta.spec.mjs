// #3423.1 giro 3, rilievo 1: la pagina d'arrivo si vede già, ma Filo non riconosce quello che mostra e per i primi quattro
// secondi rifiuta il clic vero dell'utente: la finestra chiesta con quel clic non si apre.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

// Un BMP scuro 800x600 che arriva per il 70% e poi si ferma.
function bmp(w, h) {
  const riga = Math.ceil((w * 3) / 4) * 4;
  const b = Buffer.alloc(54 + riga * h, 0x40);
  b.write('BM', 0); b.writeUInt32LE(b.length, 2); b.writeUInt32LE(0, 6); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14);
  b.writeInt32LE(w, 18); b.writeInt32LE(-h, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28); b.writeUInt32LE(0, 30);
  b.writeUInt32LE(riga * h, 34);
  return b;
}

async function sito(intanto) {
  const s = { ricevuti: 0, aperte: 0 };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { s.ricevuti++; res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { s.aperte++; res.end('aperta'); return; }
    if (req.url.startsWith('/meta.bmp')) {
      const b = bmp(800, 600); const n = Math.floor(b.length * 0.7);
      res.writeHead(200, { 'Content-Type': 'image/bmp', 'Content-Length': b.length }); res.write(b.subarray(0, n)); setTimeout(() => res.end(b.subarray(n)), 7000); return;
    }
    if (!req.url.startsWith('/arrivo')) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><title>arrivo</title>'
      + '<script>addEventListener("mousedown", () => { fetch("/clic"); window.open("/aperta"); }, true)</script>' + intanto);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  s.chiudi = async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); };
  return s;
}

for (const [nome, intanto] of [
  ['il controllo: testo scuro su bianco', '<body><p>testo</p>'],
  ['una pagina scura che lascia il fondo al browser', '<style>:root{color-scheme:dark}</style><body><h1>Benvenuto</h1><p>testo chiaro</p>'],
  ['un fondo scuro messo con ::before e il testo bianco sopra', '<style>.h{position:relative;z-index:0;color:#fff;font-size:50px;height:90vh}.h::before{content:"";position:absolute;inset:0;background:#024;z-index:-1}</style><body><div class="h">Benvenuto</div>'],
  ['un componente con la radice ombra chiusa', '<body><div></div><script>document.querySelector("div").attachShadow({mode:"closed"}).innerHTML="<h1>Benvenuto</h1><button>Entra</button>"</script>'],
  ['una foto arrivata per tre quarti', '<body style="margin:0"><img src="/meta.bmp">'],
  ['un video con la sua copertina', '<body><video width="600" height="400" poster="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2760%27 height=%2740%27%3E%3Crect width=%2760%27 height=%2740%27 fill=%27red%27/%3E%3C/svg%3E"></video>'],
]) {
  test(`r1 ${nome} si vede, e il clic vale`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120000);
    let ricevuti = 0;
    for (let giro = 0; giro < 5 && !ricevuti; giro++) {
      const s = await sito(intanto);
      try {
        await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
        const colorati = await app.evaluate(async ({ BrowserWindow }) => {
          const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
          const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
          const pausa = (n) => new Promise((r) => setTimeout(r, n));
          const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); } };
          const arrivo = new Promise((r) => wc.once('did-navigate', r));
          await clic();
          await arrivo;
          await pausa(1800);
          const b = (await wc.capturePage()).toBitmap();
          let n = 0;
          for (let i = 0; i < b.length; i += 4) if (Math.min(b[i], b[i + 1], b[i + 2]) < 250) n++;
          await clic();
          return n;
        });
        expect(colorati, 'punti colorati a schermo prima del clic').toBeGreaterThan(100);
        await new Promise((r) => setTimeout(r, 1200));
        ricevuti = s.ricevuti;
        if (ricevuti) expect(s.aperte, 'la finestra chiesta col clic vero').toBe(1);
      } finally { await s.chiudi(); }
    }
    expect(ricevuti, 'i clic arrivati alla pagina').toBeGreaterThan(0);
  });
}
