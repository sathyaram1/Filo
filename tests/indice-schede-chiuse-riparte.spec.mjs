// #825.4 — nell'app, l'indice delle schede chiuse riparte da solo: quando i modelli predefiniti arrivano dal server,
// quando l'utente cambia il modello, quando l'arricchimento di una scheda chiusa finisce senza vettore e quando la
// ricerca trova di nuovo il modello dopo un fermo. Il fornitore è finto; la configurazione remota arriva da un fetch finto.

import { test, expect } from './fixtures/electron.mjs';

const EMB = (nome) => ({ label: nome, provider: 'openrouter', model: `test/${nome}`, weights: 'open', inputs: ['text'], outputs: ['embedding'] });

async function prepara(app, { schede = 20 } = {}) {
  await app.evaluate(async (_e, n) => {
    await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: 'test-key', tavily: '' }, riassuntoSchede: { enabled: true } });
    globalThis.__emb = { chiamate: [], guasti: [] };
    globalThis.SN_PROVIDER_OPENROUTER.embed = async ({ model, texts }) => {
      globalThis.__emb.chiamate.push(model);
      const guasto = globalThis.__emb.guasti.shift();
      if (guasto) throw typeof guasto === 'object' ? Object.assign(new Error(guasto.message), guasto) : Object.assign(new Error(`OpenRouter ${guasto}`), { status: guasto });
      return { vectors: texts.map(() => [0.4, 0.3, 0.2, 0.1]) };
    };
    const items = Array.from({ length: n }, (_, i) => ({
      id: `vecchia-${i}`, url: `https://sito${i}.example.com/`, title: `Pagina ${i}`, favicon: '', snippet: `testo ${i}`,
      closedAt: new Date(Date.now() - (i + 1) * 60_000).toISOString(), reason: 'manual', coOpenUrls: [],
    }));
    await chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.ARCHIVED_TABS]: items });
    // Una scheda che entra fa partire l'indice (e prende il posto del giro dell'avvio): dopo, ripartono solo i collegamenti provati.
    await globalThis.SN_ARCHIVED_TABS.archive({ url: 'https://nuova.example.com/', title: 'Pagina nuova', snippet: 'nuova' });
  }, schede);
}

const conModello = (app, modello) => app.evaluate(async (_e, m) => (await globalThis.SN_ARCHIVED_TABS.list())
  .filter((x) => x.embedModel === m && Array.isArray(x.embedding) && x.embedding.length).length, modello);

test('i modelli predefiniti cambiano sul server: le schede chiuse si rifanno col modello nuovo, senza toccare le impostazioni', async ({ app }) => {
  await prepara(app);
  const primo = await app.evaluate(() => globalThis.SN_TEST_MODELS.registry['qwen-embed'].model);
  await expect.poll(() => conModello(app, primo), { timeout: 15_000 }).toBe(21);

  await app.evaluate(async (_e, voce) => {
    const vero = globalThis.fetch;
    globalThis.fetch = async (url, opts) => {
      if (/firestore\.googleapis\.com\/.*config\/models/.test(String(url))) {
        const doc = { fields: {
          models: { mapValue: { fields: { archive_embed: { stringValue: 'emb-due' } } } },
          modelRegistry: { mapValue: { fields: { 'emb-due': { mapValue: { fields: Object.fromEntries(Object.entries(voce).map(([k, v]) => [k,
            Array.isArray(v) ? { arrayValue: { values: v.map((x) => ({ stringValue: x })) } } : { stringValue: v }])) } } } } },
        } };
        return new Response(JSON.stringify(doc), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return vero(url, opts);
    };
    const M = process.getBuiltinModule('module');
    const D = M._cache[Object.keys(M._cache).find((x) => /services[\\/]defaultsStore\.js$/.test(x))].exports;
    // Come all'avvio con la rete lenta, all'accesso o all'apertura delle Opzioni: la configurazione si rilegge.
    await D.refresh();
  }, EMB('emb-due'));
  await expect.poll(() => conModello(app, 'test/emb-due'), { timeout: 15_000 }).toBe(21);
});

test('l\'utente sceglie un altro modello per l\'indice: le schede chiuse si rifanno con quello', async ({ app }) => {
  await prepara(app);
  const primo = await app.evaluate(() => globalThis.SN_TEST_MODELS.registry['qwen-embed'].model);
  await expect.poll(() => conModello(app, primo), { timeout: 15_000 }).toBe(21);
  await app.evaluate(async (_e, voce) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      models: { ...globalThis.SN_TEST_MODELS.models, [C.ACTIONS.ARCHIVE_EMBED]: 'emb-tre' },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry, 'emb-tre': voce },
    });
  }, EMB('emb-tre'));
  await expect.poll(() => conModello(app, 'test/emb-tre'), { timeout: 15_000 }).toBe(21);
});

test('l\'arricchimento di una scheda chiusa finisce senza vettore: l\'indice gliela rifà da solo', async ({ app }) => {
  await prepara(app, { schede: 0 });
  const primo = await app.evaluate(() => globalThis.SN_TEST_MODELS.registry['qwen-embed'].model);
  await expect.poll(() => conModello(app, primo), { timeout: 15_000 }).toBe(1);
  await app.evaluate(async () => {
    // Il riassunto dura più del giro dell'indice che la scheda nuova fa partire: quel giro la lascia al suo arricchimento.
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => {
      await new Promise((r) => setTimeout(r, 3500));
      return { text: 'Una ricetta di pane con lievito madre.', provider: attempts[0].provider, model: attempts[0].model, usage: {} };
    };
    const voce = await globalThis.SN_ARCHIVED_TABS.archive({ url: 'https://pane.example.com/', title: 'Pane in casa' });
    globalThis.__emb.guasti.push(503, 503);
    globalThis.SN_TAB_ENRICH(voce.id, { title: 'Pane in casa', content: 'Farina, acqua e lievito madre.', url: 'https://pane.example.com/' });
  });
  await expect.poll(() => app.evaluate(async () => {
    const v = (await globalThis.SN_ARCHIVED_TABS.list()).find((x) => x.title === 'Pane in casa');
    return Boolean(v && v.summary && Array.isArray(v.embedding) && v.embedding.length);
  }), { timeout: 15_000 }).toBe(true);
});

test('l\'indice fermo per i crediti finiti: la prima ricerca che trova il modello di nuovo rifà le schede', async ({ app, openTab }) => {
  await app.evaluate(() => { globalThis.__guastiPrima = [402, 402, 402, 402, 402, 402, 402, 402]; });
  await prepara(app);
  await app.evaluate(() => { globalThis.__emb.guasti.push(...globalThis.__guastiPrima); });
  // Il primo giro si ferma sui crediti e non riprova da solo.
  await expect.poll(() => app.evaluate(() => globalThis.__emb.chiamate.length), { timeout: 15_000 }).toBeGreaterThan(0);
  await new Promise((r) => setTimeout(r, 3000));
  const primo = await app.evaluate(() => globalThis.SN_TEST_MODELS.registry['qwen-embed'].model);
  expect(await conModello(app, primo)).toBeLessThan(21);
  await app.evaluate(() => { globalThis.__emb.guasti.length = 0; });

  const home = await openTab('filo://newtab/');
  await home.evaluate(() => chrome.runtime.sendMessage({ type: 'search_archived_tabs', query: 'pagina' }));
  await expect.poll(() => conModello(app, primo), { timeout: 20_000 }).toBe(21);
});

test('la privacy dell\'account esclude i servizi del modello dell\'indice: l\'avviso manda alle impostazioni di privacy, non dice che il modello è sparito', async ({ app, openTab }) => {
  const home = await openTab('filo://newtab/');
  await home.evaluate(() => {
    window.__avvisi = [];
    chrome.runtime.onMessage.addListener((m) => { if (m && m.type === window.SN_MSG.MSG.SHOW_TOAST) window.__avvisi.push(m.text); });
  });
  await prepara(app);
  await app.evaluate(() => {
    const rifiuto = { status: 404, code: 'DATA_POLICY', provider: 'openrouter', keySource: 'own',
      message: 'OpenRouter 404: {"error":{"message":"No endpoints found matching your data policy (Free model publication). Configure: https://openrouter.ai/settings/privacy"}}' };
    globalThis.__emb.guasti.push(...Array.from({ length: 8 }, () => ({ ...rifiuto })));
  });
  await expect.poll(() => home.evaluate(() => window.__avvisi.join('|')), { timeout: 15_000 }).toMatch(/privacy del tuo account OpenRouter/);
  const avvisi = await home.evaluate(() => window.__avvisi.join('|'));
  expect(avvisi).not.toMatch(/modello che non esiste|non è più disponibile/);
  expect(avvisi).toContain('Intanto le schede chiuse si cercano per parole.');
});
