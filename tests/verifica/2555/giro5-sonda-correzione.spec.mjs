// Sonda del giro 5: col menu a icone la correzione inglese di un refuso c'è, scritta sotto la griglia, ed è la prima.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { riquadroDelSegno, segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { batti } from '../../helpers/tastiera.mjs';

test.use({ argomentiInPiu: ['--lang=it-IT'], envInPiu: { LANG: 'it_IT.UTF-8', LANGUAGE: 'it_IT' } });

const PAGINA = `<!doctype html><html lang="en"><meta charset="utf-8">
<body style="margin:0;padding:20px;font:16px sans-serif">
  <textarea id="en" style="display:block;width:900px;height:90px;font:20px monospace"></textarea>
</body>`;

test('un refuso inglese: la prima proposta scritta sotto la griglia è inglese', async ({ app, openTab, testServer }) => {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: false },
      correttore: { modelloErrori: false, automatica: false, pausaRagionatoMs: 1000 },
    });
  });
  await expect.poll(() => app.evaluate(() => globalThis.__filoDizionarioDiFilo.stato().fase), { timeout: 20_000 }).toBe('pronto');
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#en').click();
  await batti(page, 'seeng ');
  const segno = segniDi(page, '.sn-spell-overlay .sn-errore', { hasText: 'seeng' });
  await expect(segno).toHaveCount(1, { timeout: 5000 });
  const b = await riquadroDelSegno(segno);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.primaCorrezione.first()).toBeVisible({ timeout: 5000 });
  const testi = await menu.locator('.sn-menu:not(.sn-menu-sub) > .sn-menu-correction').allTextContents();
  console.log('[sonda] proposte:', JSON.stringify(testi));
  await expect(menu.primaCorrezione.first()).not.toHaveText(/ginseng/i);
  await expect(menu.primaCorrezione.first()).not.toBeEmpty();
});
