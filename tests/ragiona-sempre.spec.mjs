// #3445: un modello che non lascia spegnere il ragionamento. La spiegazione della selezione, chiesta col ragionamento
// spento, arriva lo stesso (rifatta una volta con lo sforzo minimo, poi subito così), e Opzioni e Modelli predefiniti
// mostrano accanto alla voce la nota in corsivo. Il router è un finto nel main: 400 allo spento, 200 allo sforzo basso.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi, superficieDelMenu } from './helpers/menuContestuale.mjs';
import { GESTIONE, ricaricaSu } from './helpers/gestione.mjs';

// Un modello che nessun'altra funzione usa, così le richieste si contano.
const MODELLO = 'deepseek/deepseek-v4-pro';
const VOCE = { provider: 'openrouter', model: MODELLO, weights: 'open', reasoning: 'off' };
// Il rifiuto come lo inoltra il router: il corpo del produttore in metadata.raw.
const SPENTO_RIFIUTATO = JSON.stringify({
  error: {
    message: 'Provider returned error', code: 400,
    metadata: { raw: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'thinking.type: "disabled" is not supported for this model. Thinking is always on: use output_config.effort to control it.' } }), provider_name: 'Anthropic' },
  },
});

async function routerFinto(app) {
  await app.evaluate(async (_e, { rifiuto, voce }) => {
    const C = globalThis.SN_CONST;
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, openWeightsOnly: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: { ...T.registry, 'pensa-sempre': voce }, models: { ...T.models, [C.ACTIONS.EXPLAIN]: 'pensa-sempre' },
    });
    globalThis.__ragionamenti = [];
    const vero = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      if (/openrouter\.ai\/api\/v1\/models\/.+\/endpoints$/.test(u)) {
        const endpoints = [{ provider_name: 'DeepInfra', tag: 'deepinfra', supported_parameters: ['max_tokens', 'reasoning', 'tools'], max_completion_tokens: 65536 }];
        return new Response(JSON.stringify({ data: { endpoints } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (!u.includes('openrouter.ai/api/v1/chat/completions')) return vero(url, init);
      const body = JSON.parse(init.body);
      // Solo le richieste di Spiega, sul testo della pagina: i suggerimenti della home possono partire intanto.
      if (body.model === voce.model && JSON.stringify(body.messages).includes('fotosintesi')) globalThis.__ragionamenti.push(body.reasoning || null);
      if (body.reasoning && body.reasoning.enabled === false) return new Response(rifiuto, { status: 400, headers: { 'content-type': 'application/json' } });
      if (body.stream) {
        const sse = `data: ${JSON.stringify({ provider: 'DeepInfra', choices: [{ delta: { content: 'Spiegazione arrivata.' }, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`;
        return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } });
      }
      return new Response(JSON.stringify({ provider: 'DeepInfra', choices: [{ message: { content: 'Spiegazione arrivata.' }, finish_reason: 'stop' }], usage: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
  }, { rifiuto: SPENTO_RIFIUTATO, voce: VOCE });
}
const ragionamenti = (app) => app.evaluate(() => globalThis.__ragionamenti);

async function seleziona(page, da, a) {
  await page.evaluate(([da, a]) => {
    const n = document.querySelector('#t').firstChild;
    const r = document.createRange();
    r.setStart(n, da); r.setEnd(n, a);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }, [da, a]);
}

test('ragionamento spento su un modello che ragiona sempre: la spiegazione arriva, il rifiuto non si ripaga, le pagine lo dicono', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await routerFinto(app);
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><title>Post</title>'
    + '<p id="t" style="font:18px sans-serif;margin:120px 40px">La fotosintesi trasforma la luce in zuccheri dentro le foglie.</p>');
  const menu = menuDi(page);
  const sezione = menu.locator('.sn-menu-inline-explain');

  // Prima selezione: il servizio rifiuta lo spento, Filo rifà con lo sforzo minimo e la spiegazione arriva.
  const t0 = Date.now();
  await seleziona(page, 3, 14);
  await page.locator('#t').click({ button: 'right', position: { x: 60, y: 8 } });
  await expect(sezione).toContainText('Spiegazione arrivata.', { timeout: 20_000 });
  console.log(`[misura] spiegazione con la ripetizione: ${Date.now() - t0} ms`);
  await expect(sezione).not.toHaveClass(/sn-menu-inline-error/);
  await superficieDelMenu(page).screenshot({ path: 'tests/.shots/3445-spiegazione-arrivata.png' }).catch(() => {});
  expect(await ragionamenti(app)).toEqual([{ enabled: false }, { effort: 'low' }]);

  // Seconda selezione: parte subito con lo sforzo minimo, una richiesta sola.
  await page.keyboard.press('Escape');
  await seleziona(page, 15, 30);
  await page.locator('#t').click({ button: 'right', position: { x: 160, y: 8 } });
  await expect(sezione).toContainText('Spiegazione arrivata.', { timeout: 20_000 });
  expect(await ragionamenti(app)).toEqual([{ enabled: false }, { effort: 'low' }, { effort: 'low' }]);
  await page.keyboard.press('Escape');

  // Opzioni: la voce dell'utente col ragionamento spento porta la nota, in corsivo con la spiegazione al passaggio.
  const opzioni = await openTab('filo://options/options.html');
  await opzioni.waitForSelector('#useDefaultModels', { timeout: 8_000 });
  const righe = opzioni.locator('#modelRegistryList .sn-model-row:not(.sn-model-row-head)');
  const nomi = await righe.locator('.sn-model-nick').evaluateAll((els) => els.map((el) => el.value));
  const mia = righe.nth(nomi.indexOf('pensa-sempre'));
  const nota = mia.locator('.sn-model-row-nota');
  await expect(nota).toHaveText('questo modello ragiona sempre: usa lo sforzo minimo', { timeout: 10_000 });
  // Solo lei: le altre voci dello stesso registro non hanno il ragionamento spento.
  await expect(opzioni.locator('#modelRegistryList .sn-model-row-nota:visible')).toHaveCount(1);
  const corsivo = nota.locator('.filo-spiega');
  await expect(corsivo).toHaveText('ragiona sempre');
  await expect(corsivo).toHaveCSS('font-style', 'italic');
  await mia.scrollIntoViewIfNeeded();
  await corsivo.hover();
  await expect(opzioni.locator('.filo-spiega-riquadro')).toContainText('non lascia spegnere il ragionamento', { timeout: 5_000 });
  await mia.screenshot({ path: 'tests/.shots/3445-opzioni-nota.png' });

  // Modelli predefiniti dell'owner: la stessa nota sulla voce spenta, e cambiando il ragionamento sparisce.
  const gestione = await openTab(GESTIONE);
  await gestione.addInitScript((voce) => {
    const config = () => ({
      apiKeysPresent: { openrouter: true, tavily: false }, safeBrowsingKeyPresent: false,
      modelRegistry: { spento: voce, acceso: { ...voce, reasoning: 'low' } }, models: {},
      excludedProviders: (window.SN_CONST && window.SN_CONST.DEFAULT_EXCLUDED_PROVIDERS) || [],
    });
    const stub = async (msg) => {
      if (msg.type === 'defaults_get') return { ok: true, config: config() };
      if (msg.type === 'default_models_list') return { ok: true, provider: msg.provider, items: [] };
      return window.__veroSend(msg);
    };
    window.__veroSend = window.chrome.runtime.sendMessage.bind(window.chrome.runtime);
    window.chrome.runtime.sendMessage = stub;
  }, VOCE);
  await ricaricaSu(gestione, 'predefiniti');
  await expect(gestione.locator('#editor')).toBeVisible({ timeout: 8_000 });
  const righeG = gestione.locator('#modelRegistryList .sn-model-row:not(.sn-model-row-head)');
  const nomiG = await righeG.locator('.sn-model-nick').evaluateAll((els) => els.map((el) => el.value));
  const spenta = righeG.nth(nomiG.indexOf('spento'));
  const accesa = righeG.nth(nomiG.indexOf('acceso'));
  await expect(spenta.locator('.sn-model-row-nota')).toHaveText('questo modello ragiona sempre: usa lo sforzo minimo', { timeout: 10_000 });
  await expect(accesa.locator('.sn-model-row-nota')).toBeHidden();
  await spenta.screenshot({ path: 'tests/.shots/3445-predefiniti-nota.png' });
  await spenta.locator('.sn-model-reason').selectOption('low');
  await expect(spenta.locator('.sn-model-row-nota')).toBeHidden();
  await spenta.locator('.sn-model-reason').selectOption('off');
  await expect(spenta.locator('.sn-model-row-nota')).toBeVisible();
});
