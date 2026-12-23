// #1371: con «Più veloce» la richiesta della chat porta gli host nell'ordine misurato su questo computer, e Opzioni e
// Modelli predefiniti dicono accanto al modello quell'ordine e da dove viene. Il router è un finto nel main.

import { test, expect } from './fixtures/electron.mjs';
import { GESTIONE, ricaricaSu } from './helpers/gestione.mjs';

const MISURATO = 'finto/misurato';
const NUOVO = 'finto/nuovo';

async function prepara(app) {
  await app.evaluate(async (_e, { MISURATO, NUOVO }) => {
    const A = globalThis.SN_CONST.ACTIONS;
    const voce = (model, sort) => ({ provider: 'openrouter', model, weights: 'open', ...(sort ? { sort } : {}) });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, openWeightsOnly: false, ordineHost: 'throughput', apiKeys: { openrouter: 'k-test' },
      modelRegistry: { misurato: voce(MISURATO), nuovo: voce(NUOVO), economico: voce(MISURATO, 'price') },
      models: { [A.EXPLAIN]: 'misurato', [A.EXPLAIN_DEEP]: 'nuovo' },
    });
    globalThis.__richieste = [];
    globalThis.__cadute = 0;
    const vero = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const u = String(url && url.url ? url.url : url);
      if (/openrouter\.ai\/api\/v1\/models\/.+\/endpoints$/.test(u)) {
        const endpoints = [['Alfa', 'alfa/fp8'], ['Beta', 'beta'], ['DeepSeek', 'deepseek']].map(([provider_name, tag]) => ({ provider_name, tag }));
        return new Response(JSON.stringify({ data: { endpoints } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (!u.includes('openrouter.ai/api/v1/chat/completions')) return vero(url, init);
      const corpo = JSON.parse(init.body);
      globalThis.__richieste.push({ model: corpo.model, provider: corpo.provider });
      if (globalThis.__cadute > 0) { globalThis.__cadute--; return new Response('{"error":{"message":"occupato"}}', { status: 503 }); }
      const sse = `data: ${JSON.stringify({ provider: 'Beta', choices: [{ delta: { content: 'ok' } }] })}\n\n`
        + `data: ${JSON.stringify({ provider: 'Beta', choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 40 } })}\n\ndata: [DONE]\n\n`;
      return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    // Alfa scrive più in fretta, Beta comincia prima: su 200 token finisce prima Beta. DeepSeek è escluso.
    const semina = (model, servedBy, prima, totale, n) => Promise.all(Array.from({ length: n }, () => globalThis.SN_HISTORY.append({
      action: A.EXPLAIN, provider: 'openrouter', model, servedBy, input: 'x', output: 'y',
      usage: { completionTokens: 200, reasoningTokens: 0 }, timing: { firstReasoningMs: null, firstTextMs: prima, firstToolMs: null, totalMs: totale },
    })));
    await semina(MISURATO, 'DeepSeek', 100, 300, 6);
    await semina(MISURATO, 'Alfa', 3000, 4000, 6);
    await semina(MISURATO, 'Beta', 400, 2400, 6);
    await semina(NUOVO, 'Alfa', 3000, 4000, 2);
  }, { MISURATO, NUOVO });
}

async function chiedi(page, action, testo) {
  const r = await page.evaluate(async ({ action, testo }) => new Promise((risolvi) => {
    window.filo.aiStream({
      action, payload: { messages: [{ role: 'user', content: testo }] },
      onDelta() {}, onDone: () => risolvi({ ok: true }), onError: (e) => risolvi({ ok: false, e: e && e.message }),
    });
  }), { action, testo });
  expect(r.ok, JSON.stringify(r)).toBe(true);
}
const ultima = (app, model) => app.evaluate((_e, m) => globalThis.__richieste.filter((r) => r.model === m).pop().provider, model);

test('«Più veloce» chiede gli host nell\'ordine misurato, e la riga del modello dice da dove viene', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const page = await openTab('filo://dashboard/dashboard.html');

  await app.evaluate((_e, m) => globalThis.SN_PROVIDER_OPENROUTER.modelHosts({ apiKey: 'k-test', model: m }), MISURATO);
  await chiedi(page, 'explain', 'ordine misurato');
  const p = await ultima(app, MISURATO);
  expect(p.order).toEqual(['beta', 'alfa']);
  expect(p.sort).toBeUndefined();
  expect(p.ignore).toContain('DeepSeek');

  await chiedi(page, 'explain_deep', 'poche misure');
  const q = await ultima(app, NUOVO);
  expect(q.sort).toBe('throughput');
  expect(q.order).toBeUndefined();

  // Un tentativo caduto resta fuori dal tempo dell'host che poi risponde.
  await app.evaluate(() => { globalThis.__cadute = 1; });
  await chiedi(page, 'explain', 'primo tentativo caduto');
  const tempi = await app.evaluate(async () => (await globalThis.SN_HISTORY.listaPagina())[0].timing);
  expect(tempi.ritentativiMs).toBeGreaterThan(900);
  expect(tempi.firstTextMs).toBeGreaterThanOrEqual(tempi.ritentativiMs);

  // Opzioni.
  const opzioni = await openTab('filo://options/options.html');
  await opzioni.waitForSelector('#useDefaultModels', { timeout: 8_000 });
  const righe = opzioni.locator('#modelRegistryList .sn-model-row:not(.sn-model-row-head)');
  const riga = async (nome) => {
    const nomi = await righe.locator('.sn-model-nick').evaluateAll((els) => els.map((el) => el.value));
    return righe.nth(nomi.indexOf(nome));
  };
  const host = (await riga('misurato')).locator('.sn-model-row-host');
  await expect(host).toHaveText(/^Host: Beta \d+,\d s, Alfa \d+,\d s, dalle tue misure$/, { timeout: 10_000 });
  await expect((await riga('nuovo')).locator('.sn-model-row-host')).toHaveText('Host: li ordina OpenRouter per velocità');
  await expect((await riga('economico')).locator('.sn-model-row-host')).toBeHidden();
  await host.scrollIntoViewIfNeeded();
  await host.locator('.filo-spiega').hover();
  await expect(opzioni.locator('.filo-spiega-riquadro')).toContainText('risposta tipica di questo modello', { timeout: 5_000 });
  await opzioni.screenshot({ path: 'tests/.shots/1371-opzioni.png' });
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  await opzioni.mouse.move(2, 2);
  await opzioni.reload();
  await expect(host).toBeVisible({ timeout: 10_000 });
  await host.scrollIntoViewIfNeeded();
  await (await riga('nuovo')).locator('.filo-spiega').hover();
  // Beta 1 è la richiesta fatta qui sopra: anche i tempi dei riquadri entrano nelle misure.
  await expect(opzioni.locator('.filo-spiega-riquadro')).toContainText('Misurate finora: Beta 1, Alfa 2.', { timeout: 5_000 });
  await opzioni.screenshot({ path: 'tests/.shots/1371-opzioni-scuro.png' });

  // Cambiata la scelta generale la riga segue subito, senza ricaricare.
  await opzioni.locator('#ordineHost').selectOption('price');
  await expect(host).toBeHidden();
  await opzioni.locator('#ordineHost').selectOption('throughput');
  await expect(host).toBeVisible();

  // Modelli predefiniti dell'owner: la stessa riga, che segue la tendina del modello.
  const gestione = await openTab(GESTIONE);
  await gestione.addInitScript((m) => {
    const config = () => ({
      apiKeysPresent: { openrouter: true, tavily: false }, safeBrowsingKeyPresent: false,
      modelRegistry: { misurato: { provider: 'openrouter', model: m, weights: 'open', sort: 'throughput' } }, models: {}, excludedProviders: ['DeepSeek'],
    });
    window.__veroSend = window.chrome.runtime.sendMessage.bind(window.chrome.runtime);
    window.chrome.runtime.sendMessage = async (msg) => {
      if (msg.type === 'defaults_get') return { ok: true, config: config() };
      if (msg.type === 'default_models_list') return { ok: true, provider: msg.provider, items: [] };
      return window.__veroSend(msg);
    };
  }, MISURATO);
  await ricaricaSu(gestione, 'predefiniti');
  await expect(gestione.locator('#editor')).toBeVisible({ timeout: 8_000 });
  const mia = gestione.locator('#modelRegistryList .sn-model-row:not(.sn-model-row-head)').first();
  await expect(mia.locator('.sn-model-row-host')).toHaveText(/^Host: Beta .+, dalle tue misure$/, { timeout: 10_000 });
  await mia.scrollIntoViewIfNeeded();
  await gestione.screenshot({ path: 'tests/.shots/1371-predefiniti.png' });
  await mia.locator('.sn-model-sort').selectOption('latency');
  await expect(mia.locator('.sn-model-row-host')).toBeHidden();
  await mia.locator('.sn-model-sort').selectOption('throughput');
  await expect(mia.locator('.sn-model-row-host')).toBeVisible();
});
