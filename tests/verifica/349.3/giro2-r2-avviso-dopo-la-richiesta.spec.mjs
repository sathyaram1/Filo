// #349.3 giro 2, r2 — «il clic era su un pulsante d'azione» e la richiesta del sito arrivano al main da due strade senza un
// ordine fra loro. Quando la richiesta passa per prima non conta come aggiunta, e il carrello di prima resta buono. Misurato
// senza ritardi: 1 volta su 20 col mouse, 4 su 20 con Invio. Qui l'avviso si ritarda di poco, così l'ordine è fisso.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test('r2 il carrello si apre pieno anche se la lettura che aggiunge arriva un attimo prima dell\'avviso del clic', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  let prodotti = 0;
  let preparati = 0;
  const server = createServer((req, res) => {
    if (req.url === '/carrello' && /prefetch/.test(req.headers['sec-purpose'] || '')) preparati++;
    if (req.url === '/metti') prodotti++;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><meta charset="utf-8"><title>Negozio</title><body style="margin:0">${req.url === '/carrello'
      ? `<h1 id="arrivato">prodotti: ${prodotti}</h1>`
      : '<a id="vai" href="/carrello" style="display:block;height:30px">La borsa</a><button id="metti" onclick="fetch(\'/metti\')">Aggiungi al carrello</button>'}</body>`);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    await app.evaluate(() => {
      globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
      globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => true;
      const P = process.mainModule.require(`${process.cwd()}/src/main/tabs/precaricoScaduto.js`);
      const vera = P.azione;
      P.azione = (wc) => { setTimeout(() => vera(wc), 30); };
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
