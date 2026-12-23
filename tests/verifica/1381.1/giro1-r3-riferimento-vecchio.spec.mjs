// #1381.1 giro 1, rilievo 3: due conversazioni cambiate insieme, la pagina ne rilegge una sola, e trascinare l'altra
// porta il suo contenuto di prima.

import { test, expect } from '../../fixtures/electron.mjs';
import { configura, conversazione, apriPronta } from './aiuto.mjs';

test('r3 una conversazione cambiata insieme a un\'altra si trascina col contenuto di adesso', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const x = await conversazione(app, 'Titolo vecchio', [['Domanda', 'Risposta']]);
  const y = await conversazione(app, 'Altra', [['Altra domanda', 'Altra risposta']]);
  const page = await apriPronta(openTab, 'nuova');
  const voce = page.locator(`.cp-voce[data-id="${x}"]`);
  await voce.hover();
  await page.waitForTimeout(400);
  // Cambiano tutte e due nello stesso momento (due risposte che finiscono insieme, qui due titoli).
  await app.evaluate(async (_e, a) => {
    const S = globalThis.SN_CHAT_PURA_SVC;
    await Promise.all([S.modifica(a.x, { op: 'rinomina', titolo: 'Titolo nuovo' }), S.modifica(a.y, { op: 'rinomina', titolo: 'Altra cambiata' })]);
  }, { x, y });
  await expect(voce).toContainText('Titolo nuovo');
  await page.locator('#domanda').hover();
  await voce.hover();
  await page.waitForTimeout(400);
  await voce.dragTo(page.locator('#domanda'));
  await expect(page.locator('#riferimenti .cp-rif b')).toHaveText('Titolo nuovo');
});
