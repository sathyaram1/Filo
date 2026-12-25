// #1371 verifica: dalla chat della home, con un modello che ragiona in diretta. Un host che comincia subito ma pensa a
// lungo finisce dopo: l'ordine deve seguire la fine della risposta. Le misure restano dopo un riavvio delle pagine.
import { test, expect } from '../../fixtures/electron.mjs';

const MODELLO = 'finto/ragiona';

async function prepara(app) {
  await app.evaluate(async (_e, MODELLO) => {
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, openWeightsOnly: false, apiKeys: { openrouter: 'k-test' },
      modelRegistry: { prova: { provider: 'openrouter', model: MODELLO, weights: 'open', reasoning: 'high' } },
      models: { [A.FILO_CHAT]: 'prova' },
    });
    // Lesto: primo pensiero a 20 ms, poi pensa per 500. Calmo: comincia a 200 ms e finisce a 260.
    const HOST = { lesto: { nome: 'Lesto', prima: 20, pensa: 480, scrive: 20 }, calmo: { nome: 'Calmo', prima: 200, pensa: 40, scrive: 20 } };
    const PER = { throughput: ['lesto', 'calmo'], latency: ['calmo', 'lesto'], price: ['lesto', 'calmo'] };
    globalThis.__richieste = [];
    const vero = globalThis.fetch;
    const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
    globalThis.fetch = async (url, init) => {
      const u = String(url && url.url ? url.url : url);
      if (/openrouter\.ai\/api\/v1\/models\/.+\/endpoints$/.test(u)) {
        const endpoints = [['Lesto', 'lesto/fp8'], ['Calmo', 'calmo']].map(([provider_name, tag]) => ({ provider_name, tag }));
        return new Response(JSON.stringify({ data: { endpoints } }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (!u.includes('openrouter.ai/api/v1/chat/completions')) return vero(url, init);
      const corpo = JSON.parse(init.body);
      const p = corpo.provider || {};
      const h = HOST[[...(p.order || []), ...(PER[p.sort] || PER.price)].find((s) => HOST[s])];
      const n = globalThis.__richieste.push({ stream: !!corpo.stream, order: p.order, sort: p.sort, host: h.nome });
      if (!corpo.stream) return new Response(JSON.stringify({ provider: h.nome, choices: [{ message: { content: 'ok' } }], usage: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
      const enc = new TextEncoder();
      const riga = (o) => enc.encode(`data: ${JSON.stringify({ provider: h.nome, ...o })}\n\n`);
      return new Response(new ReadableStream({
        async start(c) {
          await pausa(h.prima);
          c.enqueue(riga({ choices: [{ delta: { reasoning: 'Penso alla domanda. ' } }] }));
          await pausa(h.pensa);
          c.enqueue(riga({ choices: [{ delta: { content: `Risposta ${n}.` } }] }));
          await pausa(h.scrive);
          c.enqueue(riga({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 300, completion_tokens_details: { reasoning_tokens: 280 } } }));
          c.enqueue(enc.encode('data: [DONE]\n\n'));
          c.close();
        },
      }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
  }, MODELLO);
}

const flussi = (app) => app.evaluate(() => globalThis.__richieste.filter((r) => r.stream));

test('nella chat che ragiona «Più veloce» arriva all\'host che finisce prima, non a quello che comincia prima', async ({ app, openTab }) => {
  test.setTimeout(240_000);
  await prepara(app);
  const opzioni = await openTab('filo://options/options.html');
  await opzioni.locator('#ordineHost').selectOption('throughput');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).ordineHost)).toBe('throughput');

  const home = await openTab('filo://newtab/');
  let quando = -1;
  for (let i = 0; i < 40; i++) {
    const prima = (await flussi(app)).length;
    await home.locator('#input').fill(`Curiosità numero ${i} sulle conchiglie`);
    await home.locator('#input').press('Enter');
    await expect.poll(async () => (await flussi(app)).length, { timeout: 20_000 }).toBeGreaterThan(prima);
    await expect(home.getByText(`Risposta ${await app.evaluate(() => globalThis.__richieste.map((r) => r.stream).lastIndexOf(true) + 1)}.`).first()).toBeVisible({ timeout: 20_000 });
    const ora = await app.evaluate(async (_e, m) => (await globalThis.SN_HISTORY.listaPagina()).filter((v) => v.model === m).length, MODELLO);
    expect(ora).toBeGreaterThan(0);
    if (quando < 0 && (await flussi(app)).at(-1).order) quando = i;
    if (quando >= 0 && i >= quando + 2) break;
  }
  const tutte = await flussi(app);
  console.log(JSON.stringify(tutte.map((r) => `${r.host}:${r.order ? r.order.join('>') : r.sort}`)));
  expect(quando).toBeGreaterThan(0);
  expect(tutte.at(-1).order).toEqual(['calmo', 'lesto']);
  expect(tutte.at(-1).host).toBe('Calmo');
  expect(tutte.every((r) => r.order || r.sort)).toBe(true);

  await opzioni.reload();
  const riga = opzioni.locator('#modelRegistryList .sn-model-row:not(.sn-model-row-head) .sn-model-row-host').first();
  await expect(riga).toHaveText(/^Host: Calmo .+ s, Lesto .+ s, dalle tue misure$/, { timeout: 10_000 });
  await opzioni.screenshot({ path: 'tests/.shots/1371-verifica-ragiona.png' });

  // Tornare a «Li sceglie Filo» toglie sia l'ordine sia la riga, e le voci della cronologia restano.
  const voci = await app.evaluate(async () => (await globalThis.SN_HISTORY.listaPagina()).length);
  await opzioni.locator('#ordineHost').selectOption('');
  await expect(riga).toBeHidden();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).ordineHost || '')).toBe('');
  const quante = tutte.length;
  await home.locator('#input').fill('Ultima domanda');
  await home.locator('#input').press('Enter');
  await expect.poll(async () => (await flussi(app)).length, { timeout: 20_000 }).toBeGreaterThan(quante);
  const dopo = (await flussi(app)).at(-1);
  expect(dopo.order).toBeUndefined();
  expect(dopo.sort).toBeUndefined();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_HISTORY.listaPagina()).length)).toBeGreaterThan(voci);
});

test('una pagina web non può chiedere le misure degli host', async ({ app, openTab, baseUrl }) => {
  await prepara(app);
  const web = await openTab(typeof baseUrl === 'string' ? baseUrl : 'https://example.com/');
  const r = await web.evaluate(async () => {
    const c = window.chrome && window.chrome.runtime;
    if (!c || !c.sendMessage) return 'niente canale';
    try { return await c.sendMessage({ type: 'host_velocita' }); } catch (e) { return `rifiuto ${e && e.message}`; }
  });
  expect(JSON.stringify(r) || '').not.toContain('modelli');
});
