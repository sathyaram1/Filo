// Verifica #1805.2 giro 1: una finestrella di accesso aperta da un incognito con Privacy massima mostra al sito l'impronta
// di quell'incognito, non quella della finestra normale, anche sulla pagina di ritorno del sito.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { guardiaAccesa } from '../../helpers/guardia.mjs';

test.use({ hostInPiu: ['sito-a.test', 'idp-b.test'] });

const PROBE = `(() => {
  const c = document.createElement('canvas'); c.width = 200; c.height = 60;
  const x = c.getContext('2d'); x.fillStyle = 'rgb(120,60,200)'; x.fillRect(0, 0, 200, 60);
  let h = 2166136261;
  for (const v of x.getImageData(0, 0, 200, 60).data) h = Math.imul(h ^ v, 16777619) >>> 0;
  return h;
})()`;

async function apriSiti() {
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const port = srv.address().port;
    if (u.pathname === '/login') {
      res.writeHead(302, { Location: `http://sito-a.test:${port}/ritorno?w=${u.searchParams.get('w')}` });
      res.end();
      return;
    }
    const login = `http://idp-b.test:${port}/login?client_id=filo&redirect_uri=x&w=${u.searchParams.get('w')}-popup`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><title>${u.pathname}</title><p id="ok">${u.pathname}</p>
<button id="accedi" onclick='window.open(${JSON.stringify(login)}, "_blank", "width=480,height=600")'>Accedi</button>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  return {
    url: (w) => `http://sito-a.test:${port}/pagina?w=${w}`,
    async close() { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); },
  };
}

async function trova(app, pezzo, tetto = 20000) {
  const fine = Date.now() + tetto;
  while (Date.now() < fine) {
    for (const p of app.windows()) {
      try { if (!p.isClosed() && p.url().includes(pezzo)) { await p.waitForSelector('#ok', { timeout: 1500 }); return p; } } catch (_) {}
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('pagina non trovata: ' + pezzo);
}

async function leggi(page) {
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  return page.evaluate(PROBE);
}

test('Privacy massima in incognito: la pagina di ritorno nella finestrella ha l\'impronta dell\'incognito, non della finestra normale', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const s = await apriSiti();
  try {
    await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { cookies: { mode: 'privacy', trustedSites: [] } } } }));
    const normale = await leggi(await openTab(s.url('normale').replace('/pagina', '/ritorno')));

    await shell.evaluate(() => window.filoShell.openIncognito());
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs)), { timeout: 15000 }).toBe(true);
    await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(u); }, s.url('inc'));
    const scheda = await trova(app, 'w=inc');
    const nellaScheda = await leggi(scheda);
    await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(u); }, s.url('inc2').replace('/pagina', '/ritorno'));
    const ritornoInScheda = await leggi(await trova(app, 'w=inc2'));

    await scheda.click('#accedi');
    const ritorno = await trova(app, 'ritorno?w=inc-popup');
    const nellaFinestrella = await leggi(ritorno);

    expect(nellaScheda).not.toBe(normale);
    expect(ritornoInScheda, 'la stessa pagina in una scheda dello stesso incognito').not.toBe(normale);
    expect(nellaFinestrella, 'la finestrella ricollega l\'incognito alla finestra normale').not.toBe(normale);
    expect(nellaFinestrella).toBe(ritornoInScheda);
  } finally { await s.close(); }
});
