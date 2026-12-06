import { test, expect } from '../../fixtures/electron.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';

const TA = '<textarea id="f" lang="it" style="display:block;width:700px;height:260px;font:22px sans-serif;padding:28px 8px 8px"></textarea>';
const PAGINA = `<!doctype html><meta charset="utf-8"><body style="margin:0;font:16px sans-serif;background:#fff"><main style="padding:120px 20px 2000px">${TA}</main></body>`;

async function prova(app, openTab, testServer, testo, conValore, nome) {
  await app.evaluate(async (_e, conValore) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: true },
      correttore: { automatica: false, segnaposti: true, pausaRagionatoMs: 1000 },
    });
    const finto = async ({ messages }) => {
      const t = String(messages[messages.length - 1].content);
      const text = conValore && String(messages[0].content).includes('proponi SUGGERIMENTI') && t.includes('14xx')
        ? '[nel 14xx][nel 1492][Cristoforo Colombo sbarcò in America il 12 ottobre 1492][segnaposto]' : '[][][][nessuno]';
      return { text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, conValore);
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#f').click();
  await page.keyboard.type(testo);
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `tests/.shots/2925-esplora-${nome}.png` }).catch(() => {});
  return segniDi(page, '.sn-spell-overlay .sn-suggerimento').allTextContents();
}

const DATE = 'martedì 2 ottobre 2024, martedì 3 ottobre 2024. ';
test('A solo date', async ({ app, openTab, testServer }) => {
  console.log('A', JSON.stringify(await prova(app, openTab, testServer, DATE, true, 'a')));
});
test('B con 14xx', async ({ app, openTab, testServer }) => {
  console.log('B', JSON.stringify(await prova(app, openTab, testServer, `nel 14xx.\n${DATE}`, true, 'b')));
});
test('C con 14xx senza valore', async ({ app, openTab, testServer }) => {
  console.log('C', JSON.stringify(await prova(app, openTab, testServer, `nel 14xx.\n${DATE}`, false, 'c')));
});
test('D una riga sola', async ({ app, openTab, testServer }) => {
  console.log('D', JSON.stringify(await prova(app, openTab, testServer, `ciao. ${DATE}`, false, 'd')));
});
