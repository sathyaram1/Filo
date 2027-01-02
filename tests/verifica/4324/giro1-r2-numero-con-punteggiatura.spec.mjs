// r2: il numero di una domanda copiato con la punteggiatura intorno apre quella domanda, non un'altra che lo contiene.
import { test, expect } from '../../fixtures/electron.mjs';
import { mainFinto, domanda, MANAGE, aspettaAvvio } from '../../helpers/gestioneMainFinto.mjs';

test('r2 — «D-83.», «(D-83)» e «D-83?» aprono D-83 anche se c’è D-183', async ({ app, openTab }) => {
  const ora = Date.now();
  await mainFinto(app, { feedbacks: [], riferimenti: {}, domande: [
    domanda(183, { titolo: 'Un’altra', creataIl: ora, modificataIl: ora }),
    domanda(83, { titolo: 'Come si paga Filo?', stato: 'chiusa', esito: { ok: true, scelta: 0 } }),
  ] });
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.locator('.gp-app[data-id="domande"]').click({ position: { x: 20, y: 12 } });
  await page.locator('.gp-app[data-id="cerca"]').click({ position: { x: 20, y: 12 } });
  const aperte = {};
  for (const q of ['D-83.', '(D-83)', 'D-83?', 'D-83']) {
    await page.locator('#mgSearchInput').fill(q);
    await page.waitForTimeout(400);
    aperte[q] = await page.locator('#mgDomandaDettaglio .mg-dq').first().getAttribute('data-id');
  }
  expect(aperte).toEqual({ 'D-83.': 'D-83', '(D-83)': 'D-83', 'D-83?': 'D-83', 'D-83': 'D-83' });
});
