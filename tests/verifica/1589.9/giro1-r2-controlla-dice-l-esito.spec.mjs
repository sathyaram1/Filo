// #1589.9, giro 1, r2 e r3 — dopo «Controlla» su una parola di una casella di una riga la riga dice com'è finita, anche
// quando la correzione è la stessa che il dizionario proponeva già e quando la risposta non si legge.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SANITA = 'fascicolosanitario.regione-di-prova.test';
test.use({ hostInPiu: [SANITA] });

async function menuSullaParola({ app, openTab, testServer, risposta }) {
  await app.evaluate(async (_e, risposta) => {
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'test-key', tavily: '' },
      models: { ...globalThis.SN_TEST_MODELS.models }, modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
    });
    globalThis.SN_PROVIDERS.completeWithFallback = async () => {
      await new Promise((r) => setTimeout(r, 400));
      return { text: risposta, provider: 'openrouter', model: 'stub', usage: {} };
    };
  }, risposta);
  const p = await openTab(testServer.html(`<!doctype html><title>Cerca</title><body style="margin:0;padding:30px">
    <input id="riga" lang="it" style="width:600px;font:22px monospace;display:block"></body>`).replace('127.0.0.1', SANITA));
  await p.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  await p.locator('#riga').click();
  await p.keyboard.type('esami Mario Rossi famigla ', { delay: 15 });
  await p.waitForTimeout(1200);
  await p.locator('#riga').click({ button: 'right', position: { x: 13.2 * 21, y: 14 } });
  const menu = menuDi(p);
  await expect(menu.primaCorrezione).toContainText('famiglia', { timeout: 10_000 });
  await menu.voce('Controlla').click();
  await expect(menu.locator('.sn-menu-segno')).toContainText('Controllo la parola…');
  await expect(menu.locator('.sn-menu-segno').filter({ hasText: 'Controllo la parola' })).toHaveCount(0, { timeout: 15_000 });
  return menu;
}

test('r2: il modello conferma la proposta del dizionario, e la riga lo dice col suo perché', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const menu = await menuSullaParola({ app, openTab, testServer, risposta: '[famigla][famiglia][Manca una i.][errore]' });
  await expect(menu.primaCorrezione).toContainText('famiglia');
  await expect(menu.primaCorrezione).toContainText('Manca una i.');
});

test('r3: una risposta vuota del modello non diventa «va bene così»', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const menu = await menuSullaParola({ app, openTab, testServer, risposta: '' });
  await expect(menu.locator('.sn-menu-segno')).toContainText('Il controllo non è riuscito.');
});
