// «Sposta» sulla carta di una sveglia non distrugge la bozza nel campo della chat (#870.2): la frase prende il posto
// della bozza come una battuta, e Ctrl+Z riporta esattamente la bozza.

import { test, expect } from './fixtures/electron.mjs';

const NEWTAB = 'filo://newtab/';
const BOZZA = 'scrivi una lettera lunga al condominio sul riscaldamento';

const execAction = (app, action) =>
  app.evaluate((_electron, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), action);

test('«Sposta» della sveglia: Ctrl+Z riporta la bozza che c\'era nel campo', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);
  await page.waitForLoadState('domcontentloaded');
  await execAction(app, { type: 'SVEGLIA', time: '06:30', label: 'palestra' });
  const card = page.locator('#accade .dash-carta', { hasText: 'palestra' });
  await expect(card).toBeVisible({ timeout: 10_000 });

  const campo = page.locator('#input');
  await campo.click();
  await page.keyboard.type(BOZZA);
  await expect(campo).toHaveValue(BOZZA);

  await card.hover();
  await card.getByRole('button', { name: 'Sposta', exact: true }).click();
  await expect(campo).toHaveValue('Sposta la sveglia «palestra» alle ');
  await expect(campo).toBeFocused();
  // Il cursore resta in fondo, pronto per l'orario.
  expect(await campo.evaluate((el) => [el.selectionStart, el.selectionEnd])).toEqual([34, 34]);

  await page.keyboard.press('ControlOrMeta+z');
  await expect(campo).toHaveValue(BOZZA);
});

test('«Sposta» col campo vuoto scrive la frase e basta', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);
  await page.waitForLoadState('domcontentloaded');
  await execAction(app, { type: 'SVEGLIA', time: '07:10', label: 'treno' });
  const card = page.locator('#accade .dash-carta', { hasText: 'treno' });
  await expect(card).toBeVisible({ timeout: 10_000 });
  await card.hover();
  await card.getByRole('button', { name: 'Sposta', exact: true }).click();
  await expect(page.locator('#input')).toHaveValue('Sposta la sveglia «treno» alle ');
});
