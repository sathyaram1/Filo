// r1: un sito che mette nel carrello con una richiesta di lettura (GET in sottofondo) lascia buona la copia di prima.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test('r1 «Aggiungi al carrello» fatto con una GET in sottofondo: il clic sul carrello lo apre col prodotto dentro', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  let prodotti = 0;
  const borse = [];
  const server = createServer((req, res) => {
    if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    let corpo = 'ok';
    if (req.url === '/negozio') {
      corpo = `<a id="carrello" href="/borsa" style="display:block;height:30px">La borsa</a>
        <button id="metti" style="height:30px" onclick="fetch('/carrello/aggiungi?id=3')">Aggiungi al carrello</button>`;
    } else if (req.url === '/borsa') { borse.push(req.headers['sec-purpose'] || ''); corpo = `<h1 id="arrivato">prodotti: ${prodotti}</h1>`; }
    else if (req.url.startsWith('/carrello/aggiungi')) prodotti++;
    res.end(`<!doctype html><meta charset="utf-8"><title>${req.url}</title><body style="margin:0">${corpo}</body>`);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    await app.evaluate(() => {
      globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
      globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => true;
    });
    const page = await openTab(`http://127.0.0.1:${server.address().port}/negozio`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    await page.waitForTimeout(1500);
    await page.hover('#carrello');
    await expect.poll(() => borse.length, { timeout: 8_000 }).toBe(1);
    await page.click('#metti');
    await expect.poll(() => prodotti).toBe(1);
    await page.waitForTimeout(1000);
    await page.click('#carrello');
    await expect(page.locator('#arrivato')).toHaveText('prodotti: 1');
  } finally { server.closeAllConnections?.(); server.close(); }
});
