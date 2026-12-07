// Esplorazione (da cancellare): a dicembre, «Riepilogo attività 2026» e «lunedì 12 gennaio» nell'app vera.
import { test, expect } from '../../fixtures/electron.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

test('esplora capodanno', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  test.skip(new Date().getMonth() !== 11 || new Date().getFullYear() !== 2026, 'solo a dicembre 2026');
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: true },
    });
    globalThis.__ocra = [];
    const finto = async ({ messages }) => {
      const t = JSON.stringify(messages);
      if (t.includes('proponi SUGGERIMENTI')) globalThis.__ocra.push(String(messages[messages.length - 1].content));
      return { text: '[][][][nessuno]', model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const html = `<!doctype html><meta charset="utf-8"><title>Note</title><body style="margin:0;padding:20px;font:16px sans-serif">
<header><h1>Riepilogo attività 2026</h1></header>
<main><textarea id="ta" spellcheck="true" lang="it" style="display:block;width:760px;height:140px;font:22px monospace"></textarea></main></body>`;
  const page = await testServer.openReady(openTab, html, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#ta').click();
  await batti(page, 'lunedì 12 gennaio abbiamo cominciato. Poi mercoledì 13 gennaio siamo partiti.');
  await expect.poll(() => app.evaluate(() => globalThis.__ocra.length), { timeout: 12_000 }).toBeGreaterThan(0);
  const [prompt] = await app.evaluate(() => globalThis.__ocra);
  console.log('PROMPT>>>', prompt.slice(prompt.indexOf('DATE')));
  expect(prompt).toContain('il 12 gennaio 2026 è lunedì (anno scritto');
  await page.waitForTimeout(1500);
  console.log('SEGNI>>>', await segniDi(page, '.sn-spell-overlay .sn-suggerimento').allTextContents());
});
