// #3423.1 giro 4, rilievo 2: la pagina d'arrivo si vede già da un secondo, ma Filo la crede ancora vuota e rifiuta il clic
// vero dell'utente: la finestra chiesta con quel clic non si apre.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const LAVORA = '<script>{const f=performance.now()+2500;while(performance.now()<f);}</script>';

async function sito(pezzi) {
  const s = { ricevuti: 0, aperte: 0 };
  const server = createServer((req, res) => {
    if (req.url.startsWith('/clic')) { s.ricevuti++; res.end('ok'); return; }
    if (req.url.startsWith('/aperta')) { s.aperte++; res.end('aperta'); return; }
    if (!req.url.startsWith('/arrivo')) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><meta charset="utf-8"><title>arrivo</title>'
      + '<script>addEventListener("mousedown", () => { fetch("/clic"); window.open("/aperta"); }, true)</script>' + ' '.repeat(4096));
    let t = 0;
    pezzi.forEach(([dopo, html], i) => { t += dopo; setTimeout(() => (i === pezzi.length - 1 ? res.end(html) : res.write(html)), t); });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.url = `http://sito-pubblico.test:${server.address().port}/arrivo`;
  s.chiudi = async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); };
  return s;
}

// `volte`: quante volte il clic deve arrivare alla pagina; una pagina che lavora si prova a tempi diversi.
for (const [nome, volte, pezzi] of [
  ['un sito scuro col testo bianco', 1, () => [[0, '<style>body{margin:0;min-height:100vh;background:#111;color:#fff}</style><body><h1>Benvenuto</h1><p>Entra con il tuo account</p>']]],
  ['un articolo scuro più lungo della finestra', 1, () => [[0, `<style>body{background:#111;color:#fff}</style><body><h1>Titolo</h1>${'<p>testo dell\'articolo</p>'.repeat(80)}`]]],
  ['una pagina comparsa a pezzi che poi esegue il suo codice', 12, (i) => [[0, '<body><div>'], [200 + i * 7, '</div><h1>Benvenuto</h1>'], [35, LAVORA]]],
  ['una pagina che mostra solo un riquadro incorporato, col clic fuori dal riquadro', 1, () => [[0, '<body style="margin:0"><div style="height:200px"></div><iframe style="border:0;width:100vw;height:60vh" srcdoc="<h1>ciao</h1>"></iframe>']]],
  ['una scheda bianca segnata solo dalla sua ombra', 1, () => [[0, '<body><div style="width:300px;height:200px;box-shadow:0 0 20px #000"></div>']]],
]) {
  test(`r2 ${nome}: il clic vale`, async ({ app, openTab, testServer }) => {
    test.setTimeout(240000);
    let ricevuti = 0; let persi = 0;
    for (let giro = 0; giro < volte + 5 && ricevuti < volte; giro++) {
      const s = await sito(pezzi(giro));
      try {
        await testServer.openReady(openTab, `<a href="${s.url}" style="display:block;width:100vw;height:100vh;background:#0f0">vai</a>`);
        const colorati = await app.evaluate(async ({ BrowserWindow }, poi) => {
          const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
          const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
          const pausa = (n) => new Promise((r) => setTimeout(r, n));
          const clic = async () => { for (const type of ['mouseDown', 'mouseUp']) { wc.sendInputEvent({ type, x: 80, y: 80, button: 'left', clickCount: 1 }); await pausa(15); } };
          const arrivo = new Promise((r) => wc.once('did-navigate', r));
          await clic();
          await arrivo;
          await pausa(1300);
          const b = (await wc.capturePage()).toBitmap();
          let n = 0;
          for (let i = 0; i < b.length; i += 4) if (Math.min(b[i], b[i + 1], b[i + 2]) < 250) n++;
          await clic();
          await pausa(poi);
          return n;
        }, volte > 1 ? 3000 : 900);
        // Se il codice parte prima che Chromium disegni, lo schermo è bianco davvero: quel giro non conta.
        if (volte === 1) expect(colorati, 'punti colorati a schermo prima del clic').toBeGreaterThan(100);
        if (colorati > 100 && s.ricevuti) { ricevuti++; if (!s.aperte) persi++; }
      } finally { await s.chiudi(); }
    }
    expect(ricevuti, 'i clic arrivati alla pagina').toBeGreaterThan(0);
    expect(persi, `clic veri rifiutati su ${ricevuti}`).toBe(0);
  });
}
