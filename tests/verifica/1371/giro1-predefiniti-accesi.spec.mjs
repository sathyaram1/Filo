// #1371 giro 1: coi modelli predefiniti accesi la scelta «Più veloce» fa comparire la riga degli host sotto ogni modello.
import { test, expect } from '../../fixtures/electron.mjs';

test('coi predefiniti accesi la riga degli host segue la scelta e mostra le misure', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    const vero = globalThis.fetch;
    globalThis.fetch = async (url, init) => (String((url && url.url) || url).includes('openrouter.ai/')
      ? new Response(JSON.stringify({ data: [] }), { status: 200, headers: { 'content-type': 'application/json' } }) : vero(url, init));
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: true, openWeightsOnly: false, apiKeys: { openrouter: 'k-test' } });
  });
  const pagina = await openTab('filo://options/options.html');
  const righe = pagina.locator('#defaultModelsList .sn-default-model-row:not(.sn-model-row-head)');
  await expect(righe.first()).toBeVisible({ timeout: 15_000 });
  await expect(pagina.locator('#defaultModelsList .sn-model-row-host:visible')).toHaveCount(0);

  await pagina.locator('#ordineHost').selectOption('throughput');
  const host = pagina.locator('#defaultModelsList .sn-model-row-host:visible');
  await expect(host.first()).toHaveText('Host: li ordina OpenRouter per velocità', { timeout: 10_000 });
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).ordineHost)).toBe('throughput');

  // Un modello di testo fra i predefiniti riceve le sue misure: alla riapertura la riga dà l'ordine.
  const modello = await app.evaluate(async () => {
    const reg = Object.values(globalThis.__filoDefaults.get().modelRegistry);
    const m = reg.find((e) => globalThis.SN_ORDINE_HOST.riguarda({ model: e.model, sort: 'throughput' })).model;
    const semina = (servedBy, prima, totale) => Promise.all(Array.from({ length: 6 }, () => globalThis.SN_HISTORY.append({
      action: globalThis.SN_CONST.ACTIONS.EXPLAIN, provider: 'openrouter', model: m, servedBy, input: 'x', output: 'y',
      usage: { completionTokens: 200, reasoningTokens: 0 }, timing: { firstTextMs: prima, totalMs: totale },
    })));
    await semina('Alfa', 3000, 4000);
    await semina('Beta', 400, 2400);
    return m;
  });
  await pagina.reload();
  await expect(pagina.locator('#defaultModelsList .sn-model-row-host', { hasText: 'dalle tue misure' }).first())
    .toHaveText('Host: Beta 2,4 s, Alfa 4,0 s, dalle tue misure', { timeout: 15_000 });
  console.log('modello', modello);
  await pagina.locator('#defaultModelsList .sn-model-row-host:visible').first().scrollIntoViewIfNeeded();
  await pagina.screenshot({ path: 'tests/.shots/1371-g1-predefiniti.png' });

  await pagina.locator('#ordineHost').selectOption('latency');
  await expect(pagina.locator('#defaultModelsList .sn-model-row-host:visible')).toHaveCount(0);
});
