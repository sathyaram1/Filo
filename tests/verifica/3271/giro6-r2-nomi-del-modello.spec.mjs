// #3271 giro 6, r2 — con un modello di riserva per la corsia veloce, la frase sul messaggio che si sta scrivendo nomina
// tutti e due i modelli che possono riceverlo, come quella sul messaggio inviato.

import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test('r2 la privacy completa nomina anche il modello di riserva che può leggere la bozza', async ({ app, openTab }) => {
  await home(app);
  await app.evaluate(async () => {
    const A = globalThis.SN_CONST.ACTIONS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [A.FILO_CHAT]: 'deepseek-flash', [A.FILO_CHAT_CORSIA]: 'pplx, jev' },
      modelRegistry: {
        ...globalThis.SN_TEST_MODELS.registry,
        pplx: { label: 'pplx', provider: 'openrouter', model: 'perplexity/pplx-decider-v1.2' },
        jev: { label: 'Jev', provider: 'openrouter', model: 'typesafe/jev-1.14' },
      },
    });
  });
  const pagina = await openTab('filo://transparency/transparency.html?doc=privacy-completa');
  const riga = (inizio) => pagina.locator('#doc-body li', { hasText: inizio }).first();
  const inviato = riga('La chat con Filo e la home.');
  const bozza = riga('Il messaggio che stai scrivendo nella home.');
  await expect(inviato).toContainText('jev', { timeout: 10_000 });
  await expect(inviato).toContainText('Perplexity');
  await expect(bozza).toContainText('Perplexity');
  await expect(bozza).toContainText('jev');
});
