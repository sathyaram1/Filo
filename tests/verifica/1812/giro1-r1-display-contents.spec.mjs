// Verifica #1812, giro 1, rilievo 1: il testo dentro un contenitore «display: contents» non si legge più.
import { test, expect } from '../../fixtures/electron.mjs';

test('r1 un testo dentro un contenitore «display: contents» si legge e finisce in archivio', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  // Come il modello base delle app SvelteKit: tutto il corpo dentro un div «display: contents», senza <main>.
  const url = testServer.html(`<!doctype html><title>Ricetta avvolta</title>
    <div style="display:contents"><h1>Il pane</h1><p>Farina, acqua e lievito madre.</p></div>`, { pubblico: true });
  await openTab(url);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, u) => {
    const m = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const t = m.tabs.find((x) => x.url === u);
    return (t && t.contentExtract) || '';
  }, url), { timeout: 8_000 }).toContain('lievito');
});
