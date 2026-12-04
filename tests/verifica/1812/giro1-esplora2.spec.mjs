// Verifica #1812, giro 1: altre porte.
import { test, expect } from '../../fixtures/electron.mjs';

const voci = (app) => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list())
  .map((e) => ({ title: e.title, url: e.url, snippet: e.snippet || '' })));

test('un testo dentro un contenitore «display: contents» si legge e finisce in archivio', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  const url = testServer.html(`<!doctype html><title>Ricetta avvolta</title>
    <div style="display:contents"><main><p>Farina, acqua e lievito madre.</p></main></div>`, { pubblico: true });
  await openTab(url);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, u) => {
    const m = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const t = m.tabs.find((x) => x.url === u);
    return (t && t.contentExtract) || '';
  }, url), { timeout: 8_000 }).toContain('lievito');
});

test('archivio senza chiave dei modelli: nessun avviso di rifiuto dell\'indice', async ({ app }) => {
  await app.evaluate(() => {
    globalThis.__avvisi = [];
    const w = console.warn;
    console.warn = (...a) => { globalThis.__avvisi.push(a.map(String).join(' ')); return w(...a); };
  });
  await app.evaluate(async () => {
    for (let i = 0; i < 3; i++) await globalThis.SN_ARCHIVED_TABS.archive({ url: `https://sito-${i}.test/`, title: `Sito ${i}`, snippet: 'testo', closedAt: new Date().toISOString() });
  });
  await new Promise((r) => setTimeout(r, 6000));
  const avvisi = await app.evaluate(() => globalThis.__avvisi.filter((s) => /indice delle schede chiuse fermo/.test(s)));
  console.log('[esplora] avvisi indice:', JSON.stringify(avvisi));
  expect(avvisi).toEqual([]);
});
