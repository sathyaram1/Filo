// Verifica #1812 giro 4: esplorazione, il testo dentro un componente (shadow DOM). Si cancella prima della critica.

import { test, expect } from '../../fixtures/electron.mjs';

test('E1 testo dentro un componente (shadow DOM): in archivio e nel testo della scheda', async ({ app, shell, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const u = testServer.html(`<!doctype html><title>Componente</title><body><ricetta-x></ricetta-x>
    <script>customElements.define('ricetta-x', class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<h1>Pane</h1><p>Farina e lievito madre.</p>'; } });</script></body>`, { pubblico: true });
  await openTab(u);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, x) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const t = tm.tabs.find((y) => y.url === x);
    return (t && t.contentExtract) || '';
  }, u), { timeout: 8_000 }).toContain('lievito');
});
