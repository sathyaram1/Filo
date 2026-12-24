// #3423.1 giro 1, rilievo 1: il secondo clic cade sulla pagina ancora bianca mentre il sito esegue il suo codice; Chromium
// lo consegna appena il codice ha scritto la pagina, e Filo lo conta come dato a una pagina già disegnata.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

// Come un'app web qualunque: corpo vuoto subito, il pacchetto dopo mezzo secondo, 0,8 secondi di lavoro, poi la pagina.
async function appWeb() {
  const sito = { ricevuti: [], aperte: 0 };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { sito.ricevuti.push(req.url); res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { sito.aperte++; res.end('aperta'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title><script>addEventListener("mousedown", (e) => {'
      + 'fetch("/clic?dato=" + Math.round(e.timeStamp) + "&montata=" + Math.round(self.montata || 0)); window.open("/aperta"); }, true)</script>'
      + `<body><div id="root"></div>${' '.repeat(5000)}`);
    setTimeout(() => res.end('<script>{ const fine = performance.now() + 800; while (performance.now() < fine); }'
      + 'document.getElementById("root").innerHTML = "<h1>nuova</h1><p>testo</p>"; self.montata = performance.now();</script></body>'), 500);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  sito.url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  sito.chiudi = async () => { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); };
  return sito;
}

// Il clic sul collegamento, poi il secondo nello stesso punto `dopo` ms dopo l'arrivo del documento, ancora bianco.
function dueClic(app, dopo) {
  return app.evaluate(async ({ BrowserWindow }, ms) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    const pausa = (n) => new Promise((r) => setTimeout(r, n));
    const clic = async () => {
      for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); }
    };
    const arrivo = new Promise((r) => wc.once('did-navigate', r));
    await clic();
    await arrivo;
    await pausa(ms);
    await clic();
    await pausa(1500);
    await wc.executeJavaScriptInIsolatedWorld(999, [{ code: "chrome.storage.local.remove(['sn_personal_dict']).then(() => 'fatto', (e) => 'errore ' + e)" }]);
  }, dopo);
}

for (const [titolo, controlla] of [
  ['r1 il clic dato alla pagina bianca mentre il sito lavora non gli fa cancellare il dizionario', async (app) => {
    expect(await app.evaluate(() => globalThis.SN_STORAGE.getRaw('sn_personal_dict', null))).toEqual(['Sathya', 'Filo']);
  }],
  ['r1 il clic dato alla pagina bianca mentre il sito lavora non gli apre una finestra', async (_app, sito) => {
    expect(sito.aperte, 'finestre aperte col clic dato prima del disegno').toBe(0);
  }],
]) {
  test(titolo, async ({ app, openTab, testServer }) => {
    test.setTimeout(120000);
    let consegnati = 0;
    // A volte Chromium scarta il clic: si ripete finché tre sono arrivati alla pagina.
    for (const dopo of [600, 800, 1000, 700, 900, 1100, 750, 850, 950, 1050]) {
      if (consegnati >= 3) break;
      const sito = await appWeb();
      try {
        await app.evaluate(() => globalThis.SN_STORAGE.setRaw('sn_personal_dict', ['Sathya', 'Filo']));
        await testServer.openReady(openTab, `<a href="${sito.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
        await dueClic(app, dopo);
        // Conta solo un clic dato prima che la pagina fosse scritta; quelli che Chromium scarta non dicono niente.
        for (const u of sito.ricevuti) {
          const q = new URL(u, sito.url).searchParams;
          expect(Number(q.get('dato')), 'il clic è partito prima del disegno').toBeLessThan(Number(q.get('montata')) || Infinity);
          consegnati++;
        }
        await controlla(app, sito);
      } finally { await sito.chiudi(); }
    }
    expect(consegnati, 'almeno un clic è arrivato alla pagina').toBeGreaterThan(0);
  });
}
