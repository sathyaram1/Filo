// #1986 giro 1: un modulo mandato allo stesso indirizzo del link già preparato deve arrivare al sito (POST), non essere
// scambiato con la pagina pronta di quel link.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' } });

async function sito() {
  const richieste = [];
  const server = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      richieste.push({ metodo: req.method, url: req.url, corpo, buio: /prerender/.test(req.headers['sec-purpose'] || '') });
      if (req.url === '/favicon.ico') { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      if (req.url === '/negozio') {
        res.end(`<!doctype html><title>negozio</title><body style="margin:0">
          <a id="vai" style="display:block;height:30px" href="/carrello">Il tuo carrello</a>
          <a id="conto" style="display:block;height:30px" href="/conto">Il tuo conto</a>
          <form method="post" action="/carrello"><input type="hidden" name="prodotto" value="mela"><button id="metti" style="height:30px">Metti nel carrello</button></form>
          <form method="post" action="/conto"><input id="nome" name="nome" value="ada"><input id="pw" type="password" name="pw"><button id="entra" style="height:30px">Entra</button></form>
          </body>`);
        return;
      }
      res.end(`<!doctype html><title>${req.url}</title><h1 id="esito">${req.method === 'POST' ? `ricevuto ${corpo}` : 'niente di nuovo'}</h1>`);
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { origin: `http://127.0.0.1:${server.address().port}`, richieste, chiudi: () => new Promise((ok) => { server.closeAllConnections?.(); server.close(ok); }) };
}

const davanti = (app, codice) => app.evaluate(({ BrowserWindow }, codice) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.find((t) => t.id === tm.activeId).view.webContents.executeJavaScript(codice).catch(() => null);
}, codice);

async function sopra(page, sel) {
  const b = await page.locator(sel).boundingBox();
  await page.mouse.move(b.x + 20, b.y + 10);
}

async function apri(app, openTab, s) {
  await app.evaluate(() => {
    globalThis.SN_PRECARICO_GIUDIZIO._perProve.usaModelloFinto(async () => JSON.stringify({ azioni: [] }));
    globalThis.SN_SISTEMA_MAIN.sullaBatteria = () => false;
  });
  const page = await openTab(`${s.origin}/negozio`);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  return page;
}

test('r1 il mouse si ferma sul link del carrello, poi «Metti nel carrello»: il prodotto arriva al negozio', async ({ app, openTab }) => {
  const s = await sito();
  try {
    const page = await apri(app, openTab, s);
    await sopra(page, '#vai');
    await expect.poll(() => s.richieste.some((r) => r.url === '/carrello' && r.buio), { timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(500);
    await sopra(page, '#metti');
    await page.waitForTimeout(200);
    await page.mouse.down(); await page.mouse.up();
    await expect.poll(() => davanti(app, 'location.pathname + " " + (document.getElementById("esito") || {}).textContent'), { timeout: 10_000 }).toBe('/carrello ricevuto prodotto=mela');
    expect(s.richieste.filter((r) => r.metodo === 'POST').map((r) => r.corpo)).toEqual(['prodotto=mela']);
  } finally { await s.chiudi(); }
});

test('r1 il mouse passa sul link del conto dopo la password, poi «Entra»: l\'accesso arriva al sito', async ({ app, openTab }) => {
  const s = await sito();
  try {
    const page = await apri(app, openTab, s);
    await page.click('#pw');
    await page.keyboard.type('segreta');
    await sopra(page, '#conto');
    await expect.poll(() => s.richieste.some((r) => r.url === '/conto' && r.buio), { timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(500);
    await sopra(page, '#entra');
    await page.waitForTimeout(200);
    await page.mouse.down(); await page.mouse.up();
    await expect.poll(() => davanti(app, 'location.pathname + " " + (document.getElementById("esito") || {}).textContent'), { timeout: 10_000 }).toBe('/conto ricevuto nome=ada&pw=segreta');
  } finally { await s.chiudi(); }
});
