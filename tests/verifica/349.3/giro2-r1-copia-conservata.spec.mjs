// #349.3 giro 2, r1 — la copia del carrello preparata prima dell'aggiunta resta nella memoria delle pagine del browser:
// quando il sito permette di conservarla, il clic la riprende da lì e il carrello si apre vuoto.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

for (const [nome, intestazioni] of [
  ['la tiene per cinque minuti', { 'Cache-Control': 'private, max-age=300' }],
  ['dice solo quando è cambiata', { 'Last-Modified': 'Mon, 01 Jan 2024 00:00:00 GMT' }],
]) {
  test(`r1 dopo «Aggiungi al carrello» il clic apre il carrello pieno anche se il sito ${nome}`, async ({ app, openTab }) => {
    test.setTimeout(60_000);
    let prodotti = 0;
    let preparati = 0;
    const server = createServer((req, res) => {
      if (req.url === '/carrello' && /prefetch/.test(req.headers['sec-purpose'] || '')) preparati++;
      if (req.url === '/metti') { req.resume(); prodotti++; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...(req.url === '/carrello' ? intestazioni : {}) });
      res.end(`<!doctype html><meta charset="utf-8"><title>Negozio</title><body style="margin:0">${req.url === '/carrello'
        ? `<h1 id="arrivato">prodotti: ${prodotti}</h1>`
        : '<a id="vai" href="/carrello" style="display:block;height:30px">La borsa</a><button id="metti" onclick="fetch(\'/metti\', { method: \'POST\' })">Aggiungi al carrello</button>'}</body>`);
    });
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    try {
      await app.evaluate(() => {
        globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
        globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => true;
      });
      const page = await openTab(`http://127.0.0.1:${server.address().port}/negozio`);
      await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
      await page.waitForTimeout(2000);
      await page.hover('#vai');
      await expect.poll(() => preparati, { timeout: 8000 }).toBe(1);
      await page.click('#metti');
      await expect.poll(() => prodotti, { timeout: 5000 }).toBe(1);
      await page.waitForTimeout(500);
      await page.click('#vai');
      await expect(page.locator('#arrivato')).toHaveText('prodotti: 1');
    } finally { server.closeAllConnections?.(); server.close(); }
  });
}
