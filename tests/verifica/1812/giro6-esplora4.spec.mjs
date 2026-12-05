// Verifica #1812 giro 6: esplorazione del canale di cancellazione (si cancella prima della critica).

import { test, expect } from '../../fixtures/electron.mjs';

test('periodo strano e richiesta da una pagina web', async ({ app, openTab, testServer }) => {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } });
    const d = new Date();
    for (const [t, g] of [['Ieri', -1], ['Oggi', 0], ['Vecchia', -40]]) {
      await globalThis.SN_ARCHIVED_TABS.archive({ url: `https://${t.toLowerCase()}.test/`, title: t, closedAt: new Date(d.getFullYear(), d.getMonth(), d.getDate() + g, 0, 30).toISOString() });
    }
  });
  const home = await openTab('filo://newtab/');
  const casi = [
    { query: 'le pagine', periodo: { da: 'xyz', a: 'abc' } },
    { query: 'le pagine', periodo: { da: '2099-01-01', a: '2000-01-01' } },
    { query: 'le pagine', periodo: { da: '0000-01-01', a: '9999-12-31' } },
    { query: '', periodo: { da: '2000-01-01', a: '2099-12-31' } },
    { query: '', periodo: 'ieri' },
    { query: '   ', periodo: null },
    { query: '<img src=x onerror=alert(1)> di ieri' },
    { query: 'x'.repeat(100_000) + ' di ieri' },
  ];
  for (const c of casi) {
    const t0 = Date.now();
    const r = await home.evaluate((m) => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', ...m }).catch((e) => ({ eccezione: String(e) })), c);
    console.log('[esplora4]', JSON.stringify(c).slice(0, 80), '=>', JSON.stringify({ ok: r.ok, n: (r.results || []).map((x) => x.title), err: r.error || r.eccezione || '' }), Date.now() - t0, 'ms');
  }
  const web = await openTab(testServer.html('<!doctype html><title>Web</title><p>ciao</p>', { pubblico: true }));
  const daWeb = await web.evaluate(() => {
    try { return typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage ? 'ha sendMessage' : 'niente'; } catch (e) { return String(e); }
  });
  console.log('[esplora4] pagina web', daWeb);
  const rubata = await web.evaluate(() => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query: '', periodo: { da: '2000-01-01', a: '2099-12-31' } })
    .then((r) => JSON.stringify(r).slice(0, 300), (e) => 'eccezione ' + String(e)));
  console.log('[esplora4] da pagina web', rubata);
});
