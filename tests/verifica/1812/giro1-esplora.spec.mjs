// Verifica #1812, giro 1: porte provate oltre le prove del lavoro.
import { test, expect } from '../../fixtures/electron.mjs';

const tm = (app) => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito));
const voci = (app) => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list())
  .map((e) => ({ title: e.title, url: e.url, snippet: e.snippet || '', closedAt: e.closedAt })));

const PAGINA = (n) => `<!doctype html><html><head><title>Pane ${n}</title></head><body>`
  + '<main><h1>Il pane</h1><p>Farina, acqua, lievito madre e sale.</p></main></body></html>';

test('chiusa al dom-ready (prima della fine del caricamento): il testo c\'è lo stesso', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  expect(await tm(app)).toBe(true);
  const N = 8;
  for (let i = 0; i < N; i++) {
    const url = testServer.html(PAGINA(`d${i}`), { pubblico: true });
    await app.evaluate(async ({ BrowserWindow }, u) => {
      const m = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
      const tab = m.openTab(u);
      const t = typeof tab === 'object' && tab ? tab : m.tabs.find((x) => x.id === tab);
      await new Promise((ok) => { t.view.webContents.once('dom-ready', () => { m.closeTab(t.id, { via: 'prova' }); ok(); }); });
    }, url);
  }
  await expect.poll(async () => (await voci(app)).filter((v) => /^Pane d\d$/.test(v.title) && v.snippet.includes('lievito')).length,
    { timeout: 15_000 }).toBe(N);
});

test('una pagina con un riquadro che arriva dopo il caricamento: il testo si legge una volta sola', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    const T = globalThis.SN_TESTO_PAGINA;
    globalThis.__letture = [];
    const leggi = T.leggi;
    T.leggi = (wc, limite) => { globalThis.__letture.push({ url: wc.getURL(), t: Date.now() }); return leggi(wc, limite); };
  });
  const dentro = testServer.html('<!doctype html><p>pubblicità</p>');
  const url = testServer.html(`<!doctype html><title>Con riquadro</title><main><p>Farina e lievito.</p></main>
    <script>addEventListener('load', () => setTimeout(() => { const f = document.createElement('iframe'); f.src = ${JSON.stringify(dentro)}; document.body.append(f); }, 300));</script>`);
  await openTab(url);
  const letture = () => app.evaluate((_e, u) => globalThis.__letture.filter((l) => l.url === u).length, url);
  await expect.poll(letture, { timeout: 8_000 }).toBeGreaterThan(0);
  await new Promise((r) => setTimeout(r, 1500));
  expect(await letture()).toBe(1);
});

test('un\'app a pagina singola cambia pagina senza ricaricare e si chiude: in archivio va il testo della pagina nuova', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  const url = testServer.html('<!doctype html><title>App</title><main id="m"><p>Prima pagina: lievito madre.</p></main>', { pubblico: true });
  const page = await openTab(url);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, u) => {
    const m = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const t = m.tabs.find((x) => x.url === u);
    return (t && t.contentExtract) || '';
  }, url), { timeout: 8_000 }).toContain('lievito');
  await page.evaluate(() => {
    history.pushState({}, '', '/seconda');
    document.title = 'App seconda';
    document.getElementById('m').innerHTML = '<p>Seconda pagina: zucchine grigliate.</p>';
  });
  await new Promise((r) => setTimeout(r, 800));
  await app.evaluate(({ BrowserWindow }) => {
    const m = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const t = m.tabs.find((x) => /\/seconda$/.test(x.url || ''));
    m.closeTab(t.id, { via: 'prova' });
  });
  await expect.poll(async () => (await voci(app)).find((v) => /\/seconda$/.test(v.url))?.snippet || '', { timeout: 10_000 }).toContain('zucchine');
});

const giorno = (deltaGiorni, ore) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + deltaGiorni, ore, 0).toISOString();
};

test('riassunto spento: «cancella le pagine che ho visitato ieri» propone quelle di ieri', async ({ app, openTab }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await app.evaluate(async (_e, lista) => { for (const s of lista) await globalThis.SN_ARCHIVED_TABS.archive(s); }, [
    { url: 'https://oggi-uno.test/', title: 'Oggi uno', closedAt: giorno(0, 0), senzaRiassunto: true, snippet: 'oggi' },
    { url: 'https://ieri-uno.test/', title: 'Ieri uno', closedAt: giorno(-1, 9), senzaRiassunto: true, snippet: 'ieri' },
    { url: 'https://ieri-due.test/', title: 'Ieri due', closedAt: giorno(-1, 20), senzaRiassunto: true, snippet: 'ieri' },
  ]);
  // Col riassunto spento la chiusura segna così ogni scheda (il testo resta sul computer).
  await app.evaluate(async () => {
    for (const e of await globalThis.SN_ARCHIVED_TABS.list()) await globalThis.SN_ARCHIVED_TABS.update(e.id, { senzaRiassunto: true, snippet: e.title });
  });
  const home = await openTab('filo://newtab/');
  // Come la manda il modello della chat: la richiesta e la finestra che ci ha letto.
  const r = await home.evaluate(() => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query: 'le pagine che ho visitato ieri', periodo: { periodo: 'ieri' } }));
  console.log('[esplora] cancella ieri:', JSON.stringify({ ok: r.ok, error: r.error, detail: r.detail, titoli: (r.results || []).map((x) => x.title) }));
  expect(r.ok).toBe(true);
  expect((r.results || []).map((x) => x.title).sort()).toEqual(['Ieri due', 'Ieri uno']);
});
