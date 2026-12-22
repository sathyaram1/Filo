// Verifica #2776, giro 7, rilievo 2: la parola col refuso vicino a «password» arriva al modello del correttore come dato
// riservato, e resta senza segno e senza correzione. Le stesse parole scritte giuste arrivano.

import { test, expect } from '../../fixtures/electron.mjs';
import { batti } from '../../helpers/tastiera.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
  <textarea id="ta" lang="it" style="display:block;width:760px;height:120px;font:22px monospace"></textarea>
</body>`;

const CASI = [
  ['La password è troppo corrta. ', 'corrta', 'corta'],
  ['La password è sbaliata. ', 'sbaliata', 'sbagliata'],
  ['La password dovrebe essere lunga. ', 'dovrebe', 'dovrebbe'],
  ['La password resta quela di prima. ', 'quela', 'quella'],
];

for (const [frase, sbagliata, giusta] of CASI) {
  test(`r2 «${frase.trim()}»: «${sbagliata}» prende il segno del correttore`, async ({ app, openTab, testServer }) => {
    await app.evaluate(async (_e, { sbagliata, giusta }) => {
      const C = globalThis.SN_CONST;
      await globalThis.SN_STORAGE.updateSettings({
        useDefaultModels: false,
        apiKeys: { openrouter: 'k-test' },
        models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
        modelRegistry: globalThis.SN_TEST_MODELS.registry,
        featureFlags: { spellcheck: true, spellcheckContext: false },
        correttore: { modelloErrori: true, ripetizioni: false, automatica: false },
      });
      const finto = async ({ messages }) => {
        const testo = String(messages[messages.length - 1].content);
        const text = testo.includes(sbagliata) ? `[${sbagliata}][${giusta}][battitura][errore]` : 'NIENTE';
        return { text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
      };
      globalThis.SN_PROVIDERS.completeWithFallback = finto;
      globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
    }, { sbagliata, giusta });
    const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
    await page.locator('#ta').click();
    await batti(page, frase, { delay: 20 });
    await expect(segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: sbagliata })).toHaveCount(1, { timeout: 10_000 });
  });
}
