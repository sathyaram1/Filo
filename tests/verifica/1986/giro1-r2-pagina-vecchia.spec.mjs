// #1986 giro 1: la pagina preparata prima di un'azione dell'utente sulla stessa pagina non si mostra dopo, vecchia.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' } });

async function sito() {
  const richieste = [];
  let nel = 0;
  const server = createServer((req, res) => {
    richieste.push({ metodo: req.method, url: req.url, prima: !!req.headers['sec-purpose'] });
    if (req.url === '/metti') { nel++; res.writeHead(200); res.end('ok'); return; }
    if (req.url !== '/negozio' && req.url !== '/carrello') { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(req.url === '/carrello' ? `<!doctype html><title>carrello</title><h1 id="esito">prodotti: ${nel}</h1>` : `<!doctype html><title>negozio</title><body style="margin:0">
      <a id="vai" style="display:block;height:30px" href="/carrello">Il tuo carrello</a>
      <button id="metti" style="display:block;height:30px" onclick="fetch('/metti', { method: 'POST' }).then(() => { document.title = 'messo'; })">Metti nel carrello</button></body>`);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { origin: `http://127.0.0.1:${server.address().port}`, richieste, chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }) };
}

test('r2 dopo «Metti nel carrello» il link del carrello mostra il prodotto, anche se il mouse ci era già passato', async ({ app, openTab }) => {
  const s = await sito();
  try {
    await app.evaluate(() => {
      globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
      globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => false;
    });
    const page = await openTab(`${s.origin}/negozio`);
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
    const sopra = async (sel) => { const b = await page.locator(sel).boundingBox(); await page.mouse.move(b.x + 20, b.y + 10); };
    await sopra('#vai');
    await expect.poll(() => s.richieste.some((r) => r.url === '/carrello' && r.prima), { timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(1500);
    await sopra('#metti');
    await page.mouse.down(); await page.mouse.up();
    await expect(page).toHaveTitle('messo');
    await sopra('#vai');
    await page.waitForTimeout(600);
    await page.mouse.down(); await page.mouse.up();
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.executeJavaScript('(document.getElementById("esito") || {}).textContent').catch(() => null);
    }), { timeout: 10_000 }).toBe('prodotti: 1');
  } finally { await s.chiudi(); }
});
