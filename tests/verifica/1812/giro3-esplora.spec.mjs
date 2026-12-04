// Verifica #1812 giro 3: esplorazione. Blocco geografico fuori dalla parte principale, chiusura durante il caricamento,
// chiusura in blocco appena caricate, pagina disegnata dallo script dopo il caricamento.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const LUNGO = Array.from({ length: 60 }, (_, i) => `<p>Paragrafo ${i}: il consiglio comunale ha discusso a lungo del bilancio, delle strade e delle scuole del quartiere.</p>`).join('');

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

test('blocco geografico scritto fuori dalla parte principale, con un articolo lungo: scatta', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    globalThis.__geo = [];
    globalThis.SN_GEOBLOCK.onDetected((s) => globalThis.__geo.push(s));
  });
  const url = testServer.html(`<!doctype html><title>Il consiglio comunale</title>
    <header><nav>Home Cronaca Sport</nav></header>
    <div class="player"><p>This video is not available in your country</p></div>
    <main><h1>Il consiglio comunale</h1>${LUNGO}</main>`, { pubblico: true });
  await openTab(url);
  await new Promise((r) => setTimeout(r, 3500));
  const segnali = await app.evaluate((_e, u) => globalThis.__geo.filter((s) => s.url === u).length, url);
  expect(segnali).toBeGreaterThan(0);
});

test('scheda chiusa mentre carica ancora (un\'immagine lenta): in archivio ha il suo testo', async ({ app, shell }) => {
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
    await new Promise((r) => setTimeout(r, 5000));
    console.log('[giro3 focaccia]', JSON.stringify((await voci(app)).filter((v) => /Focaccia/.test(v.title))));
    await expect.poll(async () => (await voci(app)).filter((v) => /^Focaccia \d$/.test(v.title) && v.snippet.includes('lievito')).length,
      { timeout: 15_000 }).toBe(5);
  } finally { srv.chiudi(); }
});

test('cinque schede chiuse tutte insieme appena caricate: ognuna ha il suo testo', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const urls = Array.from({ length: 5 }, (_, i) => testServer.html(`<!doctype html><title>Grissini ${i}</title><main><p>Grissini con lievito di birra e semola.</p></main>`, { pubblico: true }));
  await app.evaluate(async ({ BrowserWindow }, lista) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const schede = lista.map((x) => { const tab = tm.openTab(x); return typeof tab === 'object' && tab ? tab : tm.tabs.find((y) => y.id === tab); });
    await Promise.all(schede.map((t) => new Promise((ok) => t.view.webContents.once('did-finish-load', ok))));
    tm.closeAllTabs();
  }, urls);
  await expect.poll(async () => (await voci(app)).filter((v) => /^Grissini \d$/.test(v.title) && v.snippet.includes('lievito')).length,
    { timeout: 15_000 }).toBe(5);
});

test('pagina disegnata dallo script dopo il caricamento, chiusa dopo un secondo: in archivio ha il testo disegnato', async ({ app, shell, testServer }) => {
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

test('app a pagina singola: navigazione interna dopo tre secondi, poi chiusa: in archivio il testo della pagina chiusa', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const u = testServer.html(`<!doctype html><title>Video in vetrina</title><body><main id="app"><h1>In vetrina</h1><p>Trapano, viti e tasselli.</p></main>
    <script>window.addEventListener('load', () => setTimeout(() => { history.pushState({}, '', location.pathname + '?v=2'); document.title = 'Pizza fatta in casa'; document.getElementById('app').innerHTML = '<h1>Pizza</h1><p>Impasto con lievito madre, riposo di una notte.</p>'; }, 3000));</script></body>`, { pubblico: true });
  await app.evaluate(async ({ BrowserWindow }, x) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const tab = tm.openTab(x);
    const t = typeof tab === 'object' && tab ? tab : tm.tabs.find((y) => y.id === tab);
    await new Promise((ok) => t.view.webContents.once('did-finish-load', ok));
    await new Promise((ok) => setTimeout(ok, 4000));
    tm.closeTab(t.id, { via: 'prova' });
  }, u);
  await expect.poll(async () => (await voci(app)).filter((v) => v.title === 'Pizza fatta in casa').map((v) => v.snippet).join('|'),
    { timeout: 10_000 }).toContain('lievito');
});
