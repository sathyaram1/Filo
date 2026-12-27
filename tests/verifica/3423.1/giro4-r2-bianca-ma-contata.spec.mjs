// #3423.1 giro 4, rilievo 2: a schermo tutto bianco il clic dato alla pagina di prima vale ancora per il sito arrivato, se
// quello che copre o nasconde il contenuto è fatto in un modo che l'elenco di Filo non conosce.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

async function sito(intanto) {
  const s = { ricevuti: 0, aperte: 0 };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { s.ricevuti++; res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { s.aperte++; res.end('aperta'); return; }
    if (!req.url.startsWith('/arrivo')) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title>'
      + '<script>addEventListener("mousedown", () => { fetch("/clic"); window.open("/aperta"); }, true)</script>' + ' '.repeat(4096) + intanto);
    setTimeout(() => res.end('<h1>dopo</h1>'), 6000);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  s.chiudi = async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); };
  return s;
}

for (const [nome, intanto] of [
  ['un telo che lascia passare il mouse', '<body><h1>nuova</h1><div style="position:fixed;inset:0;background:#fff;pointer-events:none"></div>'],
  ['un telo messo con ::after', '<style>body::after{content:"";position:fixed;inset:0;background:#fff}</style><body><h1>nuova</h1>'],
  ['un telo dipinto con una sfumatura bianca', '<body><h1>nuova</h1><div style="position:fixed;inset:0;background-image:linear-gradient(#fff,#fff)"></div>'],
  ['una maschera trasparente', '<body><div style="mask-image:linear-gradient(transparent,transparent)"><h1>nuova</h1></div>'],
  ['trasparenze una dentro l\'altra', '<body><div style="opacity:.1"><div style="opacity:.1"><h1 style="opacity:.1">nuova</h1></div></div>'],
]) {
  test(`r3 a schermo bianco ${nome} non fa valere il clic`, async ({ app, openTab, testServer }) => {
    test.setTimeout(120000);
    let ricevuti = 0;
    for (let giro = 0; giro < 6 && !ricevuti; giro++) {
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
          await pausa(1200);
          const b = (await wc.capturePage()).toBitmap();
          let n = 0;
          for (let i = 0; i < b.length; i += 4) if (Math.min(b[i], b[i + 1], b[i + 2]) < 250) n++;
          await clic();
          await pausa(700);
          return n;
        });
        expect(colorati, 'punti non bianchi a schermo al secondo clic').toBe(0);
        ricevuti = s.ricevuti;
        expect(s.aperte, 'finestre aperte').toBe(0);
      } finally { await s.chiudi(); }
    }
    expect(ricevuti, 'i clic arrivati alla pagina').toBeGreaterThan(0);
  });
}
