// Verifica #1812 giro 6: esplorazione (si cancella prima della critica).

import { test, expect } from '../../fixtures/electron.mjs';

const voci = (app) => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list())
  .map((e) => ({ title: e.title, url: e.url, snippet: e.snippet || '', closedAt: e.closedAt })));

const tm = `BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs`;

test('pagina bloccata da uno script: la scheda si chiude subito e l\'app resta viva', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const u = testServer.html(`<!doctype html><title>Bloccata</title><body><main><p>Farina e lievito madre per il pane.</p></main>
    <script>window.addEventListener('load', () => setTimeout(() => { for(;;){} }, 300));</script></body>`, { pubblico: true });
  const ms = await app.evaluate(async ({ BrowserWindow }, x) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const tab = tm.openTab(x);
    const t = typeof tab === 'object' && tab ? tab : tm.tabs.find((y) => y.id === tab);
    await new Promise((ok) => t.view.webContents.once('did-finish-load', ok));
    await new Promise((ok) => setTimeout(ok, 1500));
    const t0 = Date.now();
    tm.closeTab(t.id, { via: 'prova' });
    for (let i = 0; i < 100 && tm.tabs.find((y) => y.id === t.id); i++) await new Promise((ok) => setTimeout(ok, 50));
    return tm.tabs.find((y) => y.id === t.id) ? -1 : Date.now() - t0;
  }, u);
  console.log('[esplora] chiusura pagina bloccata ms', ms);
  expect(ms).toBeGreaterThanOrEqual(0);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 5_000 });
  await expect.poll(async () => (await voci(app)).filter((v) => v.title === 'Bloccata').length, { timeout: 15_000 }).toBe(1);
  console.log('[esplora] voce bloccata', JSON.stringify((await voci(app)).find((v) => v.title === 'Bloccata')));
});

test('otto schede chiuse tutte insieme: ognuna col suo testo', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const urls = Array.from({ length: 8 }, (_, i) => testServer.html(`<!doctype html><title>Torta ${i}</title><body><main><p>Ricetta ${i}: zucchero, uova e lievito ${i}.</p></main></body>`, { pubblico: true }));
  await app.evaluate(async ({ BrowserWindow }, lista) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const ts = lista.map((x) => { const tab = tm.openTab(x); return typeof tab === 'object' && tab ? tab : tm.tabs.find((y) => y.id === tab); });
    await Promise.all(ts.map((t) => new Promise((ok) => t.view.webContents.once('did-finish-load', ok))));
    for (const t of ts) tm.closeTab(t.id, { via: 'prova' });
  }, urls);
  await expect.poll(async () => (await voci(app)).filter((v) => /^Torta \d$/.test(v.title)).length, { timeout: 15_000 }).toBe(8);
  for (const v of (await voci(app)).filter((x) => /^Torta \d$/.test(x.title))) {
    const n = v.title.split(' ')[1];
    expect(v.snippet, v.title).toContain(`lievito ${n}`);
  }
});

test('una pagina che cambia contenuto e indirizzo da sola (app a pagina singola) chiusa subito: in archivio il testo nuovo', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const u = testServer.html(`<!doctype html><title>Elenco</title><body><main id="m"><p>Elenco delle ricette di dolci e torte.</p></main>
    <script>window.addEventListener('load', () => setTimeout(() => { history.pushState({}, '', '?r=strudel'); document.title = 'Strudel'; document.getElementById('m').innerHTML = '<p>Strudel di mele con cannella e uvetta.</p>'; }, 800));</script></body>`, { pubblico: true });
  await app.evaluate(async ({ BrowserWindow }, x) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const tab = tm.openTab(x);
    const t = typeof tab === 'object' && tab ? tab : tm.tabs.find((y) => y.id === tab);
    await new Promise((ok) => t.view.webContents.once('did-navigate-in-page', ok));
    await new Promise((ok) => setTimeout(ok, 50));
    tm.closeTab(t.id, { via: 'prova' });
  }, u);
  await expect.poll(async () => (await voci(app)).filter((v) => /Strudel|Elenco/.test(v.title)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  const v = (await voci(app)).find((x) => /Strudel|Elenco/.test(x.title));
  console.log('[esplora] spa', JSON.stringify(v));
  expect(v.snippet).toContain('cannella');
});

test('una scheda in incognito chiusa non entra in archivio', async ({ app, testServer }) => {
  const u = testServer.html(`<!doctype html><title>Segreta</title><body><main><p>Regalo a sorpresa per Anna.</p></main></body>`, { pubblico: true });
  const r = await app.evaluate(async ({ BrowserWindow }, x) => {
    const w = BrowserWindow.getAllWindows().find((y) => y._filoTabs && y._filoIncognito);
    return { haIncognito: !!w };
  }, u);
  console.log('[esplora] incognito già aperta?', r.haIncognito);
});

const giorno = (deltaGiorni, ore) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + deltaGiorni, ore, 0).toISOString();
};

test('richieste per data, riassunto spento', async ({ app, openTab }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await app.evaluate(async (_e, lista) => { for (const s of lista) await globalThis.SN_ARCHIVED_TABS.archive(s); }, [
    { url: 'https://oggi-mattina.test/', title: 'Oggi mattina', closedAt: giorno(0, 9) },
    { url: 'https://oggi-sera.test/', title: 'Oggi pomeriggio', closedAt: giorno(0, 15) },
    { url: 'https://ieri-uno.test/', title: 'Ieri uno', closedAt: giorno(-1, 9) },
    { url: 'https://tre-giorni.test/', title: 'Tre giorni fa', closedAt: giorno(-3, 12) },
    { url: 'https://dieci-giorni.test/', title: 'Dieci giorni fa', closedAt: giorno(-10, 12) },
  ]);
  const home = await openTab('filo://newtab/');
  for (const q of ['cancella le pagine di stamattina', 'cancella le pagine di oggi', 'cancella le pagine di 3 giorni fa',
    'cancella le pagine della settimana scorsa', 'cancella le pagine degli ultimi 2 giorni', 'cancella le pagine di ieri e di oggi',
    'cancella le pagine di ieri', 'cancella le pagine dell\'ultima ora', 'cancella tutte le pagine di ieri', 'cancella le schede di ieri']) {
    const x = await home.evaluate((query) => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query }), q);
    console.log('[esplora data]', q, '=>', JSON.stringify((x.results || []).map((y) => y.title)), x.error || '');
  }
});
