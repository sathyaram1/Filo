// Verifica #1812 giro 6: esplorazione (si cancella prima della critica).

import { test, expect } from '../../fixtures/electron.mjs';

const voci = (app) => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list())
  .map((e) => ({ title: e.title, url: e.url, snippet: e.snippet || '', closedAt: e.closedAt })));

async function apriAspettaChiudi(app, u, attesaMs) {
  return app.evaluate(async ({ BrowserWindow }, { x, ms }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const tab = tm.openTab(x);
    const t = typeof tab === 'object' && tab ? tab : tm.tabs.find((y) => y.id === tab);
    await new Promise((ok) => t.view.webContents.once('did-finish-load', ok));
    await new Promise((ok) => setTimeout(ok, ms));
    const estratto = t.contentExtract || '';
    const t0 = Date.now();
    tm.closeTab(t.id, { via: 'prova' });
    for (let i = 0; i < 100 && tm.tabs.find((y) => y.id === t.id); i++) await new Promise((ok) => setTimeout(ok, 50));
    return { estratto, ms: Date.now() - t0 };
  }, { x: u, ms: attesaMs });
}

test('pagina che si blocca dopo la prima lettura: in archivio resta il testo letto al caricamento', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const u = testServer.html(`<!doctype html><title>Bloccata dopo</title><body><main><p>Farina e lievito madre per il pane.</p></main>
    <script>window.addEventListener('load', () => setTimeout(() => { for(;;){} }, 3000));</script></body>`, { pubblico: true });
  const r = await apriAspettaChiudi(app, u, 4500);
  console.log('[esplora2] bloccata dopo', JSON.stringify(r));
  await expect.poll(async () => (await voci(app)).filter((v) => v.title === 'Bloccata dopo').length, { timeout: 15_000 }).toBe(1);
  const v = (await voci(app)).find((x) => x.title === 'Bloccata dopo');
  console.log('[esplora2] voce', JSON.stringify(v));
  expect(v.snippet).toContain('lievito');
});

test('pagina occupata per due secondi dallo script alla chiusura: in archivio ha il testo', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const u = testServer.html(`<!doctype html><title>Occupata</title><body><main><p>Farina e lievito madre per il pane.</p></main>
    <script>window.addEventListener('load', () => setTimeout(() => { const f = Date.now() + 2500; while (Date.now() < f) {} }, 3000));</script></body>`, { pubblico: true });
  const r = await apriAspettaChiudi(app, u, 3300);
  console.log('[esplora2] occupata', JSON.stringify(r));
  await expect.poll(async () => (await voci(app)).filter((v) => v.title === 'Occupata').length, { timeout: 15_000 }).toBe(1);
  const v = (await voci(app)).find((x) => x.title === 'Occupata');
  console.log('[esplora2] voce', JSON.stringify(v));
  expect(v.snippet).toContain('lievito');
});

test('richieste per data, riassunto spento, orari nel passato', async ({ app, openTab }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  const ora = Date.now();
  const d = new Date();
  const ieri = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12, 0).toISOString();
  const tre = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 3, 12, 0).toISOString();
  const dieci = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 10, 12, 0).toISOString();
  await app.evaluate(async (_e, lista) => { for (const s of lista) await globalThis.SN_ARCHIVED_TABS.archive(s); }, [
    { url: 'https://mezzora.test/', title: 'Mezz ora fa', closedAt: new Date(ora - 30 * 60_000).toISOString() },
    { url: 'https://treore.test/', title: 'Tre ore fa', closedAt: new Date(ora - 3 * 3600_000).toISOString() },
    { url: 'https://ieri-uno.test/', title: 'Ieri uno', closedAt: ieri },
    { url: 'https://tre-giorni.test/', title: 'Tre giorni fa', closedAt: tre },
    { url: 'https://dieci-giorni.test/', title: 'Dieci giorni fa', closedAt: dieci },
  ]);
  const home = await openTab('filo://newtab/');
  for (const q of ['cancella le pagine di oggi', 'cancella le pagine dell\'ultima ora', 'cancella le pagine di stamattina',
    'cancella le pagine della settimana scorsa', 'cancella le pagine di questa settimana', 'cancella le pagine degli ultimi 2 giorni',
    'cancella le pagine di ieri e di oggi', 'cancella le pagine delle ultime due ore', 'cancella le pagine di ieri']) {
    const x = await home.evaluate((query) => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query }), q);
    console.log('[esplora2 data]', q, '=>', JSON.stringify((x.results || []).map((y) => y.title)), JSON.stringify(x.error || x.messaggio || ''));
  }
});
