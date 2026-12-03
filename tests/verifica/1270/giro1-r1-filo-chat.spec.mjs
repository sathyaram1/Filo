// Verifica #1270 giro 1: con le animazioni tolte, il filo dell'attesa della chat (l'indicatore che dice «Filo sta
// lavorando») resta in moto, più lento, mentre Filo aspetta la prima parola del modello e mentre ragiona.
import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage, configureModel, copione, ripristina } from '../../helpers/copione.mjs';

const azione = (app, a) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x), { type: 'IMPOSTA_ESTETICA', ...a });

async function siMuove(page) {
  const tratto = page.locator('.dash-activity .dash-activity-filo-tratto');
  await expect(tratto).toHaveAttribute('d', /^M/, { timeout: 5_000 });
  const d1 = await tratto.getAttribute('d');
  await page.waitForTimeout(1_200);
  return (await tratto.getAttribute('d')) !== d1;
}

test('controllo di serie', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configureModel(app);
  await copione(app, [{ prima: 4_000, pensa: ['Ci penso. ', 'Ancora un momento. ', 'Quasi. ', 'Ecco. '], ogni: 1_500, testo: 'Fatto.' }]);
  await page.locator('#input').fill('ciao');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-activity')).toBeVisible({ timeout: 5_000 });
  expect(await siMuove(page), 'prima').toBe(true);
  await expect(page.locator('.dash-activity')).toHaveAttribute('data-phase', 'reason', { timeout: 8_000 });
  expect(await siMuove(page), 'ragiona').toBe(true);
  await ripristina(app);
});

test('r1 animazioni tolte: il filo della chat si muove ancora mentre Filo aspetta il modello e mentre ragiona', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  await configureModel(app);
  expect((await azione(app, { token: 'motion', valore: '0' })).executed).toBe(true);
  await copione(app, [{ prima: 4_000, pensa: ['Ci penso. ', 'Ancora un momento. ', 'Quasi. ', 'Ecco. '], ogni: 1_500, testo: 'Fatto.' }]);
  await page.locator('#input').fill('ciao');
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-activity')).toBeVisible({ timeout: 5_000 });

  expect(await siMuove(page), 'prima della prima parola il filo è immobile: la chat sembra bloccata').toBe(true);
  await expect(page.locator('.dash-activity')).toHaveAttribute('data-phase', 'reason', { timeout: 8_000 });
  expect(await siMuove(page), 'mentre ragiona il filo è immobile').toBe(true);
  await page.screenshot({ path: 'tests/.shots/verifica-1270-filo-motion-0.png' });

  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toBeVisible({ timeout: 15_000 });
  await azione(app, { token: 'motion', valore: 'predefinito' });
  await ripristina(app);
});
