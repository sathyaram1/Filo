import { test, expect } from '../../fixtures/electron.mjs';
import { batti } from '../../helpers/tastiera.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';
for (const [frase, s, g] of [['La porta è troppo corrta. ', 'corrta', 'corta'], ['La password scde tra tre settimane. ', 'scde', 'scade']]) test(frase, async ({ app, openTab, testServer }) => {
  await app.evaluate(async (_e, { s, g }) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry, featureFlags: { spellcheck: true, spellcheckContext: false }, correttore: { modelloErrori: true, ripetizioni: false, automatica: false } });
    const f = async ({ messages }) => ({ text: String(messages[messages.length - 1].content).includes(s) ? `[${s}][${g}][battitura][errore]` : 'NIENTE', model: 'finto', provider: 'openrouter', costEur: 0, usage: {} });
    globalThis.SN_PROVIDERS.completeWithFallback = f; globalThis.SN_PROVIDERS.streamCompleteWithFallback = f;
  }, { s, g });
  const page = await testServer.openReady(openTab, '<!doctype html><meta charset="utf-8"><textarea id="ta" lang="it" style="width:760px;height:120px;font:22px monospace"></textarea>', { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#ta').click();
  await batti(page, frase, { delay: 20 });
  await expect(segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: s })).toHaveCount(1, { timeout: 10_000 });
});
