// #1690.1 giro 1, rilievo 1 — la password scritta con la parola dopo attaccata dal punto: il testo parte oscurato, e la
// parola staccata dal punto non deve partire fra i candidati del controllo rapido.

import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const PAGINA = `<!doctype html><meta charset="utf-8"><body style="padding:20px;font:16px sans-serif"><main>
<p>Anna: ciao! ci vediamo martedì?</p>
<textarea id="ta" style="display:block;width:760px;height:140px;font:20px monospace"></textarea>
</main></body>`;

test('r1 una password attaccata dal punto alla parola dopo non parte verso il modello', async ({ app, openTab, testServer }) => {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      correttore: { modelloErrori: true },
    });
    globalThis.__partiti = [];
    const finto = async (req) => {
      globalThis.__partiti.push(req.messages.map((m) => String(m.content)).join('\n'));
      return { text: 'NIENTE', model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  const partiti = () => app.evaluate(() => globalThis.__partiti.join('\n'));
  await page.locator('#ta').click();
  await batti(page, 'la password del wifi è gattinno.ma non dirlo a nessuno ');
  await expect.poll(partiti, { timeout: 8000 }).toContain('la password del wifi è [dato riservato]');
  await batti(page, 'e poi sono stnaco.no grazie ');
  await expect.poll(partiti, { timeout: 8000 }).toContain('[stnaco]');
  expect((await partiti()).includes('gattinno'), 'la password è partita in chiaro').toBe(false);
});
