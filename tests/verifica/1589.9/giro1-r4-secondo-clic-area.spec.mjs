// #1589.9, giro 1, r4 — in un'area di testo, un secondo clic su «Controlla» dopo «va bene così» non dice che il
// controllo non è riuscito.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SANITA = 'fascicolosanitario.regione-di-prova.test';
test.use({ hostInPiu: [SANITA] });

test('r4: in un\'area di testo il secondo clic su «Controlla» lascia scritto «va bene così»', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'test-key', tavily: '' },
      models: { ...globalThis.SN_TEST_MODELS.models }, modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
    });
    globalThis.SN_PROVIDERS.completeWithFallback = async () => ({ text: 'NIENTE', provider: 'openrouter', model: 'stub', usage: {} });
  });
  const p = await openTab(testServer.html(`<!doctype html><title>Cerca</title><body style="margin:0;padding:30px">
    <textarea id="area" lang="it" style="width:600px;height:120px;font:22px monospace;display:block"></textarea></body>`).replace('127.0.0.1', SANITA));
  await p.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  await p.locator('#area').click();
  await p.keyboard.type('esami Mario Rossi famigla ', { delay: 15 });
  await p.waitForTimeout(1200);
  await p.locator('#area').click({ button: 'right', position: { x: 13.2 * 21, y: 14 } });
  const menu = menuDi(p);
  const segno = menu.locator('.sn-menu-segno');
  await menu.voce('Controlla').click();
  await expect(segno).toContainText('«famigla» va bene così.', { timeout: 10_000 });
  await menu.voce('Controlla').click();
  await p.waitForTimeout(2000);
  await expect(segno).toContainText('«famigla» va bene così.');
});
