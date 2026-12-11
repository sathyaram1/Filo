// #1381.1 giro 2, rilievo 1: dopo «Rifai la risposta», tornato con la freccia alla risposta di prima, l'Annulla non
// toglie il tentativo nuovo e risponde con una frase generica.

import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { configura, apriPronta, chiedi } from './aiuto.mjs';

test('r1 l\'Annulla di un Rifai toglie il tentativo nuovo anche dopo una freccia', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  await app.evaluate(() => {
    let n = 0;
    const prima = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async (o) => {
      n += 1;
      const r = await prima({ ...o, onDelta: (d) => o.onDelta && o.onDelta(`${d} n${n}`) });
      return { ...r, text: `${r.text} n${n}` };
    };
  });
  const page = await apriPronta(openTab, 'nuova');
  await chiedi(page, 'Dimmi');
  const cella = page.locator('.cp-risposta').first();
  await expect(cella).toContainText('n1', { timeout: 10_000 });
  await cella.click({ button: 'right' });
  await menuDi(page).voce('Rifai la risposta').click();
  await expect(cella).toContainText('n2', { timeout: 10_000 });
  // Rilegge quella di prima con la freccia, poi decide che il tentativo nuovo non lo vuole.
  await cella.locator('.cp-tentativi button[title="Risposta di prima"]').click();
  await expect(cella).toContainText('n1');
  await page.locator('#esito button', { hasText: 'Annulla' }).click();
  await expect(cella.locator('.cp-tentativi')).toHaveCount(0);
  await expect(cella).toContainText('n1');
  await expect(page.locator('#esito')).not.toContainText('Non ci sono riuscito');
});
