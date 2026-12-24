// #3130, giro 1 — coi passi dell'utente: chiede una cosa, il motore rifiuta, Filo lo sa; richiede, il motore risponde e i
// risultati arrivano. La ricerca è quella vera: finti sono solo il modello e la rete verso il motore.

import { test, expect } from '../../fixtures/electron.mjs';

test('la ricerca rifiutata si vede non riuscita, e la stessa domanda rifatta poco dopo trova i risultati', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const cerca = { text: 'Cerco.', actions: [{ type: 'CERCA_WEB', query: 'anomaly orari museo' }] };
    const turni = [cerca, { text: 'PRIMA_RISPOSTA.', actions: [] }, cerca, { text: 'SECONDA_RISPOSTA.', actions: [] }];
    globalThis.__visti = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (opts) => {
      const n = globalThis.__visti.push(JSON.stringify(opts.messages || [])) - 1;
      const a = opts.attempts[0];
      return { text: JSON.stringify(turni[Math.min(n, turni.length - 1)]), model: a.model, provider: a.provider, usage: {} };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({
      text: JSON.stringify({ text: '', actions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {},
    });
    const vero = globalThis.fetch;
    globalThis.__bloccato = true;
    globalThis.__richieste = [];
    globalThis.fetch = async (url, init) => {
      if (!String(url).startsWith('https://html.duckduckgo.com/')) return vero(url, init);
      globalThis.__richieste.push(String(init.body));
      return globalThis.__bloccato
        ? new Response('<html><body><form id="challenge-form" action="//duckduckgo.com/anomaly.js?sv=html&amp;cc=botnet" method="POST"><div class="anomaly-modal__title">Unfortunately, bots use DuckDuckGo too.</div></form></body></html>', { status: 202 })
        : new Response('<a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fmuseo.example%2Forari&amp;rut=1">Orari</a> <a class="result__snippet" href="#">Aperto dalle 9</a>', { status: 200 });
    };
  });

  const chiedi = async (testo, risposta) => {
    await page.locator('#input').fill(testo);
    await page.locator('#sendBtn').click();
    await expect(page.locator('.dash-bubble-filo', { hasText: risposta })).toBeVisible({ timeout: 20_000 });
  };
  const visti = () => app.evaluate(() => globalThis.__visti);

  const t0 = Date.now();
  await chiedi('a che ora apre il museo?', 'PRIMA_RISPOSTA');
  console.log('attesa col motore bloccato, ms:', Date.now() - t0);
  let v = await visti();
  expect(v[1]).toContain('ha rifiutato la richiesta');
  expect(v[1]).not.toContain('nessun risultato');
  const attivita = await page.locator('body').evaluate((b) => b.textContent);
  expect(attivita).toContain('Ricerca non riuscita');

  await app.evaluate(() => { globalThis.__bloccato = false; });
  await chiedi('riprova', 'SECONDA_RISPOSTA');
  v = await visti();
  expect(v[3]).toContain('https://museo.example/orari');
  expect(await app.evaluate(() => globalThis.__richieste)).toEqual(Array(3).fill('q=anomaly%20orari%20museo'));
});
