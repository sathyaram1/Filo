import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

// #2934 — Alt+S su una pagina il cui sito non ha ancora risposto: la carta di «Aperti per dopo» dice quale pagina è
// (titolo o indirizzo), non «Nuova scheda» con la foto di una scheda vuota. In incognito e nella finestra normale.

async function sitoCheTarda(ms) {
  const attese = [];
  const server = createServer((req, res) => {
    const t = setTimeout(() => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><head><title>Pagina tardiva</title></head><body><h1>Pagina tardiva</h1></body></html>');
    }, ms);
    attese.push({ res, t });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const chiudi = async () => {
    for (const { res, t } of attese.splice(0)) { clearTimeout(t); try { res.end(''); } catch (_) {} }
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  };
  return { url: `http://localhost:${server.address().port}/p`, chiudi };
}

const riconoscibile = (titolo) => titolo !== 'Nuova scheda' && (titolo === 'Pagina tardiva' || /localhost/.test(titolo));

test('in incognito la pagina salvata prima che il sito risponda ha in Aperti per dopo un titolo che la riconosce', async ({ app, shell, testServer, openTab }) => {
  const sito = await sitoCheTarda(15000);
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
    }, sito.url);
    await new Promise((r) => setTimeout(r, 800));
    await app.evaluate(({ BrowserWindow }) => {
      globalThis.__filoShortcuts.dispatch('save-for-later', BrowserWindow.getAllWindows().find((x) => x._filoIncognito));
    });
    let salvate = [];
    await expect.poll(async () => {
      salvate = await app.evaluate(async () => (await globalThis.__filoStorage.runIncognito(() => globalThis.SN_SAVED_PAGES.list())).map((p) => ({ url: p.url, title: p.title })));
      return salvate.length;
    }, { timeout: 12000 }).toBe(1);
    expect(salvate[0].url).toBe(sito.url);
    expect(riconoscibile(salvate[0].title), `titolo salvato: «${salvate[0].title}»`).toBe(true);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab('filo://home/home.html?lenta=1'));
    let lista = null;
    await expect.poll(() => { lista = app.windows().find((w) => { try { return w.url().includes('lenta=1'); } catch (_) { return false; } }); return !!lista; }, { timeout: 8000 }).toBe(true);
    await expect(lista.locator('.sn-card')).toHaveCount(1, { timeout: 8000 });
    await expect(lista.locator('.sn-card').first()).toContainText('localhost');
    await expect(lista.locator('.sn-card').first()).not.toContainText('Nuova scheda');
  } finally {
    await sito.chiudi();
  }
});

test('nella finestra normale la pagina salvata prima che il sito risponda ha un titolo che la riconosce', async ({ app, testServer, openTab }) => {
  const sito = await sitoCheTarda(15000);
  try {
    await testServer.openReady(openTab, '<!doctype html><title>Finestra normale</title><h1>Finestra normale</h1>');
    await app.evaluate(({ BrowserWindow }, u) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      w._filoTabs.openTab(u); w.show(); w.focus();
    }, sito.url);
    await new Promise((r) => setTimeout(r, 800));
    await app.evaluate(({ BrowserWindow }) => {
      globalThis.__filoShortcuts.dispatch('save-for-later', BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito));
    });
    let salvata = null;
    await expect.poll(async () => {
      salvata = await app.evaluate(async (_e, u) => (await globalThis.SN_SAVED_PAGES.list()).find((p) => p.url === u) || null, sito.url);
      return !!salvata;
    }, { timeout: 12000 }).toBe(true);
    expect(riconoscibile(salvata.title), `titolo salvato: «${salvata.title}»`).toBe(true);
    expect(salvata.thumbnail || '', 'niente foto di una scheda vuota').toBe('');
  } finally {
    await sito.chiudi();
  }
});

// #2934.1 — la stessa scheda chiusa a mano prima che il sito risponda: linguetta, archivio delle chiuse e Ctrl+Shift+T
// la chiamano col nome del sito, non «Nuova scheda».
test('una scheda chiusa prima che il sito risponda si riconosce fra le chiuse di recente', async ({ app, shell, testServer, openTab }) => {
  const sito = await sitoCheTarda(15000);
  const host = new URL(sito.url).host;
  try {
    await testServer.openReady(openTab, '<!doctype html><title>Finestra normale</title><h1>Finestra normale</h1>');
    await app.evaluate(({ BrowserWindow }, u) => {
      BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.openTab(u);
    }, sito.url);
    const linguetta = async () => ((await shell.evaluate(() => window.filoShell.tabs.snapshot())).tabs || [])
      .filter((t) => t.url === sito.url).map((t) => t.title);
    await expect.poll(linguetta, { timeout: 5000 }).toEqual([host]);
    await new Promise((r) => setTimeout(r, 800));
    await app.evaluate(({ BrowserWindow }, u) => {
      const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
      tm.closeTab(tm.tabs.find((t) => t.url === u).id);
    }, sito.url);
    let archiviata = null;
    await expect.poll(async () => {
      archiviata = await app.evaluate(async (_e, u) => (await globalThis.SN_ARCHIVED_TABS.list()).find((t) => t.url === u) || null, sito.url);
      return !!archiviata;
    }, { timeout: 8000 }).toBe(true);
    expect(archiviata.title).toBe(host);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.riapriChiusa());
    await expect.poll(linguetta, { timeout: 5000 }).toEqual([host]);
  } finally {
    await sito.chiudi();
  }
});
