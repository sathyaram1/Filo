// #1371 giro 1: da zero, senza misure seminate. Il router finto ubbidisce a `order` e a `sort` e gli host hanno tempi
// veri: chi sceglie «Più veloce» in Opzioni finisce sull'host che risponde prima, e la riga del modello lo dice.
import { test, expect } from '../../fixtures/electron.mjs';

const MODELLO = 'finto/dal-freddo';

async function prepara(app) {
  await app.evaluate(async (_e, MODELLO) => {
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, openWeightsOnly: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: { prova: { provider: 'openrouter', model: MODELLO, weights: 'open' } },
      models: { [A.EXPLAIN]: 'prova', [A.FILO_CHAT]: 'prova' },
    });
    // Alfa scrive in un lampo ma comincia tardi; Beta comincia subito e finisce prima. Vietato è il più svelto, ma escluso.
    const HOST = {
      alfa: { nome: 'Alfa', prima: 700, dopo: 20 },
      beta: { nome: 'Beta', prima: 60, dopo: 200 },
      deepseek: { nome: 'DeepSeek', prima: 5, dopo: 5 },
    };
    const PER = { throughput: ['deepseek', 'alfa', 'beta'], latency: ['deepseek', 'beta', 'alfa'], price: ['alfa', 'beta'] };
    globalThis.__richieste = [];
    const vero = globalThis.fetch;
    const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
    globalThis.fetch = async (url, init) => {
      const u = String(url && url.url ? url.url : url);
      if (/openrouter\.ai\/api\/v1\/models\/.+\/endpoints$/.test(u)) {
        const endpoints = [['Alfa', 'alfa/fp8'], ['Beta', 'beta/turbo'], ['DeepSeek', 'deepseek']].map(([provider_name, tag]) => ({ provider_name, tag }));
        return new Response(JSON.stringify({ data: { endpoints } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (!u.includes('openrouter.ai/api/v1/chat/completions')) return vero(url, init);
      const corpo = JSON.parse(init.body);
      const p = corpo.provider || {};
      const fuori = (p.ignore || []).map((x) => x.toLowerCase());
      const fila = [...(p.order || []), ...(PER[p.sort] || PER.price)].filter((s) => HOST[s] && !fuori.includes(HOST[s].nome.toLowerCase()));
      const h = HOST[fila[0]];
      globalThis.__richieste.push({ order: p.order, sort: p.sort, ignore: p.ignore, host: h.nome, stream: !!corpo.stream });
      if (!corpo.stream) return new Response(JSON.stringify({ provider: h.nome, choices: [{ message: { content: 'ok' } }], usage: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
      const enc = new TextEncoder();
      const riga = (o) => enc.encode(`data: ${JSON.stringify({ provider: h.nome, ...o })}\n\n`);
      const flusso = new ReadableStream({
        async start(c) {
          await pausa(h.prima);
          c.enqueue(riga({ choices: [{ delta: { content: 'Ecco ' } }] }));
          await pausa(h.dopo);
          c.enqueue(riga({ choices: [{ delta: { content: 'la risposta.' }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 60 } }));
          c.enqueue(enc.encode('data: [DONE]\n\n'));
          c.close();
        },
      });
      return new Response(flusso, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
  }, MODELLO);
}

async function chiedi(page, testo) {
  const r = await page.evaluate(async (testo) => new Promise((risolvi) => {
    const t0 = performance.now();
    window.filo.aiStream({
      action: 'explain', payload: { messages: [{ role: 'user', content: testo }] },
      onDelta() {}, onDone: () => risolvi({ ok: true, ms: performance.now() - t0 }), onError: (e) => risolvi({ ok: false, e: e && e.message }),
    });
  }), testo);
  expect(r.ok, JSON.stringify(r)).toBe(true);
  return r.ms;
}
const richieste = (app) => app.evaluate(() => globalThis.__richieste);

test('dal freddo «Più veloce» arriva da solo all\'host che finisce prima, in Opzioni si legge, e la chat lo usa', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await prepara(app);
  const opzioni = await openTab('filo://options/options.html');
  await opzioni.locator('#ordineHost').selectOption('throughput');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).ordineHost)).toBe('throughput');
  const riga = opzioni.locator('#modelRegistryList .sn-model-row:not(.sn-model-row-head) .sn-model-row-host').first();
  await expect(riga).toHaveText('Host: li ordina OpenRouter per velocità', { timeout: 10_000 });

  const page = await openTab('filo://dashboard/dashboard.html');
  const tempi = [];
  let quando = -1;
  for (let i = 0; i < 45; i++) {
    tempi.push(await chiedi(page, `domanda numero ${i}`));
    const r = (await richieste(app)).at(-1);
    if (r.order && quando < 0) quando = i;
    if (quando >= 0 && i >= quando + 3) break;
  }
  const tutte = await richieste(app);
  console.log('ordine dalla richiesta', quando, JSON.stringify(tutte.map((r) => `${r.host}:${r.order ? r.order.join('>') : r.sort}`)));
  expect(tutte.slice(0, 5).every((r) => r.sort === 'throughput' && !r.order)).toBe(true);
  expect(quando).toBeGreaterThan(5);
  expect(tutte.at(-1).order).toEqual(['beta', 'alfa']);
  expect(tutte.every((r) => r.host !== 'DeepSeek' && (r.ignore || []).includes('DeepSeek') && !(r.order || []).includes('deepseek'))).toBe(true);
  console.log('ms prima', Math.round(tempi[0]), 'dopo', Math.round(tempi.at(-1)));
  expect(tempi.at(-1)).toBeLessThan(tempi[0]);

  // La chat della home passa dallo stesso ordine.
  const home = await openTab('filo://newtab/');
  await home.locator('#input').fill('Raccontami qualcosa di breve sulle conchiglie');
  await home.locator('#sendBtn').click();
  await expect(home.getByText('la risposta.').first()).toBeVisible({ timeout: 20_000 });
  const dopo = (await richieste(app)).slice(tutte.length);
  console.log('chat', JSON.stringify(dopo));
  expect(dopo.some((r) => r.stream && r.order && r.order.join() === 'beta,alfa')).toBe(true);

  await opzioni.reload();
  await expect(riga).toHaveText(/^Host: Beta \d+,\d s, Alfa \d+,\d s, dalle tue misure$/, { timeout: 10_000 });

  // Escludere un host lo toglie dall'ordine subito.
  await app.evaluate(async () => {
    const p = globalThis.SN_CONST.providerRoutingFor({ excludedProviders: ['Beta'] }, 'throughput');
    const a = globalThis.SN_VELOCITA_HOST.applica({ provider: 'openrouter', model: 'finto/dal-freddo', apiKey: 'k-test', providerRouting: p });
    globalThis.__blocco = globalThis.SN_PROVIDER_OPENROUTER.providerBlock(a.providerRouting, 'finto/dal-freddo');
  });
  const blocco = await app.evaluate(() => globalThis.__blocco);
  expect(blocco.order).toBeUndefined();
  expect(blocco.ignore).toContain('Beta');

  // Cancellata la cronologia si torna alla velocità dichiarata, senza errori.
  await app.evaluate(() => globalThis.SN_HISTORY.clear());
  await chiedi(page, 'dopo la cancellazione');
  const ultima = (await richieste(app)).at(-1);
  expect(ultima.order).toBeUndefined();
  expect(ultima.sort).toBe('throughput');

  // Il canale nuovo dà tempi e nomi di host, mai un testo della cronologia.
  const canale = await opzioni.evaluate(() => chrome.runtime.sendMessage({ type: 'host_velocita' }));
  expect(canale.ok).toBe(true);
  expect(JSON.stringify(canale)).not.toContain('domanda numero');
});
