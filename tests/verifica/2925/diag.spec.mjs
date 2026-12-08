// Esplorazione da cancellare: perché «quseta» sulla seconda riga resta sbiadita.
import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const PAGINA = `<!doctype html><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
<main>
  <p>Anna: ciao! ci vediamo martedì?</p>
  <div id="ce" contenteditable="true" lang="it" style="width:760px;min-height:90px;font:22px monospace;border:1px solid #999;margin-top:12px"></div>
</main>
</body>`;

test('diag', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: true, ripetizioni: true, automatica: false },
    });
    globalThis.__log = [];
    const finto = async ({ messages }) => {
      const sistema = String(messages[0].content);
      const t = String(messages[messages.length - 1].content);
      globalThis.__log.push({ rapido: sistema.includes('Sei il controllo rapido'), t: t.slice(-900) });
      const nuovo = (t.split('<testo_nuovo>')[1] || '').split('</testo_nuovo>')[0];
      const text = sistema.includes('Sei il controllo rapido') && nuovo.includes('quseta') ? '[quseta][questa][Refuso.][errore]' : 'NIENTE';
      return { text, model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  await page.locator('#ce').click();
  await batti(page, 'Prima riga');
  await page.keyboard.press('Enter');
  await batti(page, 'seconda riga con quseta dentro ');
  await page.waitForTimeout(5000);
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'quseta' });
  await expect(segno).toHaveClass(/zzz/, { timeout: 500 }).catch((e) => console.log('CLASSE>>>', String(e.message).slice(0, 300)));
  console.log('HTML>>>', await page.evaluate(() => document.getElementById('ce').innerHTML));
  console.log('LOG>>>', JSON.stringify(await app.evaluate(() => globalThis.__log), null, 1));
});
