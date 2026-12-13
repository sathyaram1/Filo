// Verifica #1812 giro 3, rilievo 1: alla chiusura in archivio va il testo che la pagina mostra adesso, anche se sta
// ancora caricando o se lo script l'ha disegnato dopo il caricamento.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

async function serverLento() {
  const pagine = new Map();
  const server = createServer((req, res) => {
    const id = req.url.replace(/^\//, '').split('?')[0];
    if (id === 'lenta.png') { setTimeout(() => { try { res.writeHead(200, { 'Content-Type': 'image/png' }); res.end(); } catch (_) {} }, 6000); return; }
    const p = pagine.get(id);
    if (!p) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(p);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  let n = 0;
  return {
    html(body) { const id = `p${++n}`; pagine.set(id, body); return `http://sito-pubblico.test:${port}/${id}`; },
    chiudi() { try { server.closeAllConnections?.(); } catch (_) {} server.close(); },
  };
}

const voci = (app) => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list())
  .map((e) => ({ title: e.title, snippet: e.snippet || '' })));

test('r1 scheda chiusa mentre carica ancora (un\'immagine lenta): in archivio ha il suo testo', async ({ app, shell }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const srv = await serverLento();
  try {
    for (let i = 0; i < 5; i++) {
      const u = srv.html(`<!doctype html><title>Focaccia ${i}</title><body><main><h1>Focaccia</h1><p>Farina, acqua, lievito madre e olio.</p><img src="/lenta.png"></main></body>`);
      await app.evaluate(async ({ BrowserWindow }, x) => {
        const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
        const tab = tm.openTab(x);
        const t = typeof tab === 'object' && tab ? tab : tm.tabs.find((y) => y.id === tab);
        await new Promise((ok) => { t.view.webContents.once('dom-ready', () => { tm.closeTab(t.id, { via: 'prova' }); ok(); }); });
      }, u);
    }
    await expect.poll(async () => (await voci(app)).filter((v) => /^Focaccia \d$/.test(v.title) && v.snippet.includes('lievito')).length,
      { timeout: 15_000 }).toBe(5);
  } finally { srv.chiudi(); }
});

test('r1 pagina disegnata dallo script dopo il caricamento, chiusa dopo un secondo: in archivio ha il testo disegnato', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const u = testServer.html(`<!doctype html><title>Ricettario</title><body><div id="app">Caricamento…</div>
    <script>window.addEventListener('load', () => setTimeout(() => { document.getElementById('app').innerHTML = '<main><h1>Pizza</h1><p>Impasto con lievito madre, riposo di una notte.</p></main>'; }, 300));</script></body>`, { pubblico: true });
  await app.evaluate(async ({ BrowserWindow }, x) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const tab = tm.openTab(x);
    const t = typeof tab === 'object' && tab ? tab : tm.tabs.find((y) => y.id === tab);
    await new Promise((ok) => t.view.webContents.once('did-finish-load', ok));
    await new Promise((ok) => setTimeout(ok, 1000));
    tm.closeTab(t.id, { via: 'prova' });
  }, u);
  await expect.poll(async () => (await voci(app)).filter((v) => v.title === 'Ricettario').map((v) => v.snippet).join('|'),
    { timeout: 10_000 }).toContain('lievito');
});
