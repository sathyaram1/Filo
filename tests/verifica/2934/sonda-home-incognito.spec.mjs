import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

// Sonda: la home aperta nella finestra in incognito, riconosciuta dal suo indirizzo, mostra la pagina salvata con Alt+S?

test('sonda: la home dell\'incognito mostra la pagina in caricamento salvata con Alt+S', async ({ app, shell, testServer, openTab }) => {
  const attese = [];
  const server = createServer((req, res) => {
    if (req.url.startsWith('/lento.js')) { attese.push(res); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><title>Segreta lenta</title></head><body><h1>Segreta lenta</h1><script src="/lento.js"></script></body></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://localhost:${server.address().port}/p`;
  try {
    await testServer.openReady(openTab, '<!doctype html><title>Finestra normale</title><h1>Finestra normale</h1>');
    await shell.evaluate(() => window.filoShell.openIncognito());
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
      return w ? w._filoTabs.tabs.length : 0;
    }), { timeout: 15000 }).toBe(1);
    await app.evaluate(({ BrowserWindow }, u) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
      w._filoTabs.openTab(u); w.show(); w.focus();
    }, url);
    await new Promise((r) => setTimeout(r, 800));
    await app.evaluate(({ BrowserWindow }) => {
      globalThis.__filoShortcuts.dispatch('save-for-later', BrowserWindow.getAllWindows().find((x) => x._filoIncognito));
    });
    await expect.poll(() => app.evaluate(async () => (await globalThis.__filoStorage.runIncognito(() => globalThis.SN_SAVED_PAGES.list())).length), { timeout: 12000 }).toBe(1);
    const case_ = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
      .map((w) => ({ incognito: !!w._filoIncognito, schede: w._filoTabs.tabs.map((t) => t.url) })));
    console.log('finestre prima della home:', JSON.stringify(case_));
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab('filo://home/home.html?sonda=1'));
    let lista = null;
    await expect.poll(() => { lista = app.windows().find((w) => { try { return w.url().includes('sonda=1'); } catch (_) { return false; } }); return !!lista; }, { timeout: 8000 }).toBe(true);
    const altre = app.windows().filter((w) => { try { return w.url().startsWith('filo://home/home.html') && !w.url().includes('sonda=1'); } catch (_) { return false; } });
    console.log('altre home aperte:', altre.length);
    console.log('salvata:', JSON.stringify(await app.evaluate(async () => (await globalThis.__filoStorage.runIncognito(() => globalThis.SN_SAVED_PAGES.list())).map((p) => ({ title: p.title, url: p.url, thumb: (p.thumbnail || '').length })))));
    await lista.waitForTimeout(3000);
    console.log('carte:', JSON.stringify(await lista.locator('.sn-card').allInnerTexts()));
    await expect(lista.locator('.sn-card', { hasText: 'Segreta lenta' })).toHaveCount(1, { timeout: 8000 });
  } finally {
    for (const res of attese.splice(0)) { try { res.end(''); } catch (_) {} }
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});
