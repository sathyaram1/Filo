// Verifica #1812 giro 4: esplorazione (si cancella prima della critica).

import { test, expect } from '../../fixtures/electron.mjs';

const voci = (app) => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list())
  .map((e) => ({ title: e.title, snippet: e.snippet || '' })));

async function apriEChiudi(app, url, ms) {
  return app.evaluate(async ({ BrowserWindow }, { u, ms }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const tab = tm.openTab(u);
    const t = typeof tab === 'object' && tab ? tab : tm.tabs.find((y) => y.id === tab);
    await new Promise((ok) => t.view.webContents.once('did-finish-load', ok));
    if (ms) await new Promise((ok) => setTimeout(ok, ms));
    const t0 = Date.now();
    tm.closeTab(t.id, { via: 'prova' });
    return { via: Date.now() - t0, ancora: tm.tabs.some((y) => y.id === t.id) };
  }, { u: url, ms });
}

test('E1 testo dentro un componente (shadow DOM): in archivio', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const u = testServer.html(`<!doctype html><title>Componente</title><body><ricetta-x></ricetta-x>
    <script>customElements.define('ricetta-x', class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<h1>Pane</h1><p>Farina e lievito madre.</p>'; } });</script></body>`, { pubblico: true });
  await apriEChiudi(app, u, 800);
  await expect.poll(async () => (await voci(app)).filter((v) => v.title === 'Componente').map((v) => v.snippet).join('|'), { timeout: 8_000 }).toContain('lievito');
});

test('E2 pagina bloccata dallo script: la scheda sparisce subito e in archivio resta il testo del caricamento', async ({ app, shell, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const u = testServer.html(`<!doctype html><title>Bloccata</title><body><main><p>Farina e lievito madre per la focaccia.</p></main>
    <script>window.addEventListener('load', () => setTimeout(() => { for (;;) {} }, 600));</script></body>`, { pubblico: true });
  const r = await apriEChiudi(app, u, 1500);
  console.log('E2', JSON.stringify(r));
  expect(r.ancora).toBe(false);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 500 });
  await expect.poll(async () => (await voci(app)).filter((v) => v.title === 'Bloccata').map((v) => v.snippet).join('|'), { timeout: 8_000 }).toContain('lievito');
});

test('E3 Ctrl+W dalla pagina appena caricata: in archivio col testo', async ({ app, shell, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  for (let i = 0; i < 5; i++) {
    const u = testServer.html(`<!doctype html><title>Torta ${i}</title><body><p>Uova, zucchero e lievito per dolci.</p></body>`, { pubblico: true });
    const p = await openTab(u);
    await p.keyboard.press('Control+w');
  }
  await new Promise((r) => setTimeout(r, 3000));
  console.log('E3', JSON.stringify((await voci(app)).filter((v) => /^Torta/.test(v.title))), await shell.locator('.tab').count());
  await expect.poll(async () => (await voci(app)).filter((v) => /^Torta \d$/.test(v.title) && v.snippet.includes('lievito')).length, { timeout: 10_000 }).toBe(5);
});

test('E4 col riassunto spento, «cancella le pagine di <giorno della settimana>» e «del <giorno> <mese>»', async ({ app, openTab }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  const d = new Date();
  const g = (n, h) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, h, 0).toISOString();
  await app.evaluate(async (_e, lista) => {
    for (const s of lista) { const e = await globalThis.SN_ARCHIVED_TABS.archive(s); await globalThis.SN_ARCHIVED_TABS.update(e.id, { senzaRiassunto: true, snippet: s.title }); }
  }, [
    { url: 'https://oggi.test/', title: 'Oggi', closedAt: g(0, 0), senzaRiassunto: true },
    { url: 'https://ieri.test/', title: 'Ieri', closedAt: g(-1, 10), senzaRiassunto: true },
    { url: 'https://tre.test/', title: 'Tre giorni fa', closedAt: g(-3, 10), senzaRiassunto: true },
    { url: 'https://cinque.test/', title: 'Cinque giorni fa', closedAt: g(-5, 10), senzaRiassunto: true },
  ]);
  console.log('E4 seme', JSON.stringify(await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).map((e) => [e.title, e.senzaRiassunto]))));
  const tre = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 3);
  const nome = tre.toLocaleDateString('it-IT', { weekday: 'long' });
  const data = tre.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
  const home = await openTab('filo://newtab/');
  const esiti = {};
  for (const q of [`cancella le pagine di ${nome}`, `cancella le pagine del ${data}`, 'cancella le pagine di 3 giorni fa', 'cancella le pagine di tre giorni fa', 'cancella le pagine di questa settimana', 'cancella le pagine di iery', 'cancella le pagine chiuse stamattina',
    'puoi cancellare le pagine di ieri?', 'cancella anche quelle di ieri', 'voglio eliminare le pagine di ieri', 'cancellami le pagine di ieri',
    'cancella le pagine di ieri per favore', 'cancella le pagine di questo mese', 'pagine di ieri']) {
    const x = await home.evaluate((query) => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query }), q);
    esiti[q] = x.ok ? x.results.map((y) => y.title) : x;
  }
  console.log('E4', JSON.stringify(esiti, null, 1));
});
