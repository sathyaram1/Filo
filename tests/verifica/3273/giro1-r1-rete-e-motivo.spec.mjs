// Giro 1 (#3273): l'interruttore dei pesi aperti e Perplexity, guardando le richieste di rete vere del main.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';

const PPLX = 'perplexity/pplx-decider-v1.2';

// La rete finta sta sotto il fornitore vero: si registra ogni corpo che parte verso il router.
async function reteFinta(app) {
  await app.evaluate(() => {
    const vera = globalThis.fetch;
    globalThis.__rete = { corpi: [], ripristina: () => { globalThis.fetch = vera; } };
    globalThis.fetch = async (url, init) => {
      const u = String((url && url.url) || url);
      if (!/openrouter\.ai/.test(u)) return vera(url, init);
      const corpo = init && typeof init.body === 'string' ? JSON.parse(init.body) : null;
      globalThis.__rete.corpi.push({ u, corpo, chiave: (init && init.headers && init.headers.Authorization) || '' });
      const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
      if (/\/decisions/.test(u)) {
        const answers = {};
        for (const k of Object.keys(corpo.questions || {})) answers[k] = { type: 'noul', noul: k === 'i_tema_scuro' ? 0.99 : 0.02 };
        return json({ model: corpo.model, provider: 'Perplexity', answers, usage: { input_tokens: 300, output_tokens: 0, cost: 0.00001 } });
      }
      if (/endpoints\/zdr/.test(u)) return json({ data: [{ model_id: 'perplexity/pplx-decider-v1.2', provider_name: 'Perplexity', tag: 'perplexity' }] });
      if (/\/endpoints/.test(u)) return json({ data: { endpoints: [{ provider_name: 'Perplexity', tag: 'perplexity' }] } });
      if (/chat\/completions/.test(u)) {
        const gia = globalThis.__rete.corpi.filter((c) => /chat\/completions/.test(c.u)).length;
        const delta = gia === 1
          ? { tool_calls: [{ index: 0, id: 't1', type: 'function', function: { name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'tema', valore: 'scuro' }) } }] }
          : { content: 'Fatto dal modello.' };
        if (!corpo.stream) return json({ model: corpo.model, provider: 'Together', choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }], usage: {} });
        await new Promise((r) => setTimeout(r, 1500));
        return new Response(`data: ${JSON.stringify({ model: corpo.model, provider: 'Together', choices: [{ delta }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: gia === 1 ? 'tool_calls' : 'stop' }] })}\n\ndata: [DONE]\n\n`,
          { status: 200, headers: { 'content-type': 'text/event-stream' } });
      }
      return json({ data: [] });
    };
  });
}

async function configura(app, { predefiniti, on, tutti = false, weights = 'open', model = PPLX }) {
  await app.evaluate(async (_e, { predefiniti, on, tutti, weights, model }) => {
    const T = globalThis.SN_TEST_MODELS;
    T.registry.decisore = { label: 'PPLX Decider', provider: 'openrouter', model, ...(weights ? { weights } : {}) };
    T.models.filo_chat_corsia = 'decisore';
    await globalThis.SN_STORAGE.updateSettings({
      theme: 'light', openWeightsOnly: on, ownKeyAllProviders: tutti, useDefaultModels: predefiniti, apiKeys: { openrouter: 'k-propria' },
      models: { ...T.models }, modelRegistry: { ...T.registry },
    });
  }, { predefiniti, on, tutti, weights, model });
}
const versoPerplexity = (app) => app.evaluate(() => globalThis.__rete.corpi
  .filter((c) => (c.corpo && /perplexity/i.test(JSON.stringify([c.corpo.model, c.corpo.models || '', (c.corpo.provider || {}).only || '', (c.corpo.provider || {}).order || '']))) || /decisions|perplexity/.test(c.u))
  .map((c) => c.u));
const tema = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);

for (const caso of [
  { nome: 'predefiniti, chiave propria', predefiniti: true },
  { nome: 'predefiniti, chiave propria con tutti i fornitori', predefiniti: true, tutti: true },
  { nome: 'modelli propri', predefiniti: false },
  { nome: 'modelli propri senza pesi dichiarati, id con variante', predefiniti: false, weights: '', model: '~Perplexity/PPLX-decider-v1.2:nitro' },
]) {
  test(`acceso non parte niente, spento parte: ${caso.nome}`, async ({ app }) => {
    test.setTimeout(90_000);
    await reteFinta(app);
    await configura(app, { ...caso, on: true });
    let page = await home(app);
    await chiedi(page, 'tema scuro');
    await expect.poll(() => tema(app), { timeout: 15_000 }).toBe('dark');
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 15_000 });
    expect(await versoPerplexity(app)).toEqual([]);
    const ignore = await app.evaluate(() => globalThis.__rete.corpi.filter((c) => c.corpo && c.corpo.provider).map((c) => c.corpo.provider.ignore));
    console.log(caso.nome, JSON.stringify(ignore.at(-1)));
    expect(JSON.stringify(ignore.at(-1)).toLowerCase()).toContain('perplexity');

    await configura(app, { ...caso, on: false });
    await app.evaluate(() => { globalThis.__rete.corpi.length = 0; });
    await expect.poll(() => tema(app)).toBe('light');
    const t0 = Date.now();
    await chiedi(page, 'tema scuro');
    await expect.poll(() => tema(app), { timeout: 15_000, intervals: [30] }).toBe('dark');
    console.log(caso.nome, 'spento, tema in', Date.now() - t0, 'ms', JSON.stringify(await versoPerplexity(app)));
    expect((await versoPerplexity(app)).some((u) => /decisions/.test(u))).toBe(true);
    await app.evaluate(() => globalThis.__rete.ripristina());
  });
}

test('il Prova di pplx-decider, dalla pagina e a mano, con l interruttore acceso', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await reteFinta(app);
  await configura(app, { predefiniti: true, on: true });
  const page = await openTab('filo://options/options.html');
  const riga = page.locator('#defaultModelsList .sn-default-model-row').filter({ hasText: /pplx/i });
  await expect(riga.locator('.sn-model-test')).toBeDisabled({ timeout: 10_000 });
  console.log('titolo:', await riga.locator('.sn-model-test').getAttribute('title'));
  const r = await page.evaluate((m) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.TEST_PROVIDER, provider: 'openrouter', apiKey: 'k', model: m, nickname: 'decisore' }), PPLX);
  console.log('prova:', JSON.stringify(r));
  expect(r.ok).toBe(false);
  expect(await versoPerplexity(app)).toEqual([]);
  await page.locator('#openWeightsImpact').scrollIntoViewIfNeeded();
  console.log('impatto:', await page.locator('#openWeightsImpact').innerText());
  await page.screenshot({ path: 'tests/.shots/v3273-opzioni.png' });
  const righe = await app.evaluate(async () => {
    const req = process.getBuiltinModule('module').createRequire(process.getBuiltinModule('path').join(process.cwd(), 'src', 'main', 'main.js'));
    const E = req('./services/impostazioniEffettive');
    const s = await globalThis.SN_STORAGE.getSettings();
    const r = E.righeModelli(s, await E.getEffectiveSettings(), null);
    return JSON.stringify(r).match(/.{0,300}(corsia|decisore).{0,300}/gi);
  });
  console.log('righe chat:', JSON.stringify(righe));
  await app.evaluate(() => globalThis.__rete.ripristina());
});

// La politica dice che pplx-decider ha i pesi pubblici e si spegne perché si compra da chi lo fa: Filo non può dire il contrario.
test('r1 il motivo del no su pplx-decider non dice che è proprietario o che i pesi non sono aperti', async ({ app, openTab }) => {
  await reteFinta(app);
  await configura(app, { predefiniti: true, on: true });
  const page = await openTab('filo://options/options.html');
  const frasi = await page.evaluate(async (m) => {
    const { MSG } = window.SN_MSG;
    const scelta = await chrome.runtime.sendMessage({ type: MSG.AUDIO_HOST_CHECK, action: 'filo_chat_corsia', nickname: 'decisore', provider: 'openrouter', model: m, completo: true });
    const prova = await chrome.runtime.sendMessage({ type: MSG.TEST_PROVIDER, provider: 'openrouter', apiKey: 'k', model: m, nickname: 'decisore' });
    return { scelta: JSON.stringify(scelta), prova: prova.error };
  }, PPLX);
  console.log(JSON.stringify(frasi));
  await app.evaluate(() => globalThis.__rete.ripristina());
  expect.soft(frasi.scelta).not.toMatch(/è un modello proprietario/);
  expect.soft(frasi.prova).not.toMatch(/pesi aperti: «[^»]*» non lo è/);
});
