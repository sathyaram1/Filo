// #3423.1 giro 4, rilievo 1: guardando se la pagina si vede già, Filo chiede lo stile anche dentro le parti che Chromium non ha
// calcolato (un <details> chiuso, `content-visibility: auto` fuori dalla finestra), e lo sfondo che la CSP vieta parte.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const CSP = "default-src 'none'; style-src 'unsafe-inline'";

for (const [nome, corpo] of [
  ['un riquadro richiudibile chiuso', (foto) => `<body><details><div style="width:50px;height:50px;background:url(${foto})"></div></details><p>testo</p>`],
  ['una parte lontana che Chromium non calcola', (foto) => `<body><div style="height:4000px"></div><div style="content-visibility:auto"><div style="width:50px;height:50px;background:url(${foto})"></div></div>`],
  ['solo stile iniettato in una pagina normale, che legge un campo nascosto', (foto) => `<style>*{visibility:hidden}footer{margin-top:4000px;content-visibility:auto}`
    + `body:has(input[value^="se"]) footer p{background:url(${foto})}</style><body><h1>Il tuo conto</h1><p>Saldo</p><form><input type="hidden" value="segreto"></form><footer><p>Contatti</p></footer>`],
]) {
  test(`r1 ${nome}: lo sfondo che la CSP vieta non parte`, async ({ openTab }) => {
    test.setTimeout(60000);
    const chieste = [];
    const altro = createServer((req, res) => { if (req.url.startsWith('/foto')) chieste.push(req.url); res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(PNG_1PX); });
    await new Promise((r) => altro.listen(0, '127.0.0.1', r));
    const sito = createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP });
      res.end(`<!doctype html><meta charset="utf-8">${corpo(`http://127.0.0.1:${altro.address().port}/foto`)}`);
    });
    await new Promise((r) => sito.listen(0, '127.0.0.1', r));
    try {
      const page = await openTab(`http://sito-pubblico.test:${sito.address().port}/`);
      await page.waitForTimeout(2500);
      expect(chieste, 'le richieste arrivate all\'altro server').toEqual([]);
    } finally { for (const s of [altro, sito]) { s.closeAllConnections?.(); await new Promise((r) => s.close(r)); } }
  });
}
