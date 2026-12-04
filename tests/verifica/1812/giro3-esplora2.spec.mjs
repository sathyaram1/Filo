// Verifica #1812 giro 3: una richiesta di cancellazione con «ora» (adesso) dentro non deve far giudicare tutto l'archivio.

import { test, expect } from '../../fixtures/electron.mjs';

test('«ora cancella le pagine di calcio» costa al giudice quanto «cancella le pagine di calcio»', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'test-key', tavily: '' },
      models: { ...globalThis.SN_TEST_MODELS.models },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
      riassuntoSchede: { enabled: true },
    });
    globalThis.SN_PROVIDER_OPENROUTER.embed = async ({ texts }) => ({
      vectors: texts.map((t) => (/calcio/i.test(t) ? [0.9, 0.1, 0.1, 0.1] : [0.1, 0.9, 0.2, 0.1])),
    });
    globalThis.__giudizi = 0;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ messages }) => {
      const testo = messages.map((m) => m.content).join('\n');
      if (!/eliminare dall'archivio/.test(testo)) return { text: '{}', provider: 'openrouter', model: 'stub', usage: {} };
      globalThis.__giudizi++;
      const presi = [];
      for (const m of testo.matchAll(/#(\d+) ([^\n]*) · /g)) if (/calcio/i.test(m[2])) presi.push(Number(m[1]));
      return { text: JSON.stringify({ pertinenti: presi }), provider: 'openrouter', model: 'stub', usage: {} };
    };
    const ora = Date.now();
    for (let i = 0; i < 300; i++) {
      const calcio = i % 60 === 0;
      await globalThis.SN_ARCHIVED_TABS.archive({
        url: `https://sito-${i}.example/`, title: calcio ? `Risultati di calcio ${i}` : `Ricetta numero ${i}`,
        closedAt: new Date(ora - i * 60_000).toISOString(),
      });
    }
  });
  // L'indice in sottofondo dà un vettore a tutte.
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).filter((e) => Array.isArray(e.embedding) && e.embedding.length).length),
    { timeout: 60_000 }).toBe(300);
  const home = await openTab('filo://newtab/');
  const chiedi = async (query) => {
    await app.evaluate(() => { globalThis.__giudizi = 0; });
    const r = await home.evaluate((q) => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query: q }), query);
    const giudizi = await app.evaluate(() => globalThis.__giudizi);
    return { n: (r.results || []).length, giudizi };
  };
  const senza = await chiedi('cancella le pagine di calcio');
  const conOra = await chiedi('ora cancella le pagine di calcio');
  console.log(`[giro3] senza «ora»: ${JSON.stringify(senza)}; con «ora»: ${JSON.stringify(conOra)}`);
  expect(senza.n).toBe(5);
  expect(conOra.n).toBe(5);
  expect(conOra.giudizi).toBeLessThanOrEqual(senza.giudizi + 1);
});
