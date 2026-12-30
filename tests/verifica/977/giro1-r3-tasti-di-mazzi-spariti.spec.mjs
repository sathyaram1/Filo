// #977 giro 1, r3: i tasti «Apri» ed «Elimina» di una risposta restano dopo che il loro mazzo non c'è più.
import { test, expect } from '../../fixtures/electron.mjs';
import { giriMazzi } from '../../helpers/mazziFinti.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';
import { mockScryfall, mazzo, chiedi, apri, un } from './aiuti.mjs';

test('r3 annullata la copia, «Apri» la copia non resta', async ({ app, openTab }) => {
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await mazzo(page, 'Uno');
  await giriMazzi(app, un('duplica_mazzo', {}));
  const b = await chiedi(page, 'duplica');
  await expect(b.locator('[data-apri-mazzo]')).toBeVisible();
  await b.locator('[data-annulla]').click();
  await expect(b.locator('[data-annulla]')).toHaveText('Rifai');
  await expect(b.locator('[data-apri-mazzo]')).toHaveCount(0);
});

test('r3 eliminato il mazzo, «Elimina» non resta', async ({ app, openTab }) => {
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const id = await mazzo(page, 'Uno');
  await mazzo(page, 'Vittima');
  await apri(page, id);
  await giriMazzi(app, [{ toolCalls: [{ name: 'elimina_mazzo', arguments: { mazzo: 'Vittima' } }] }, { text: '' }]);
  await page.fill('#chatInput', 'elimina vittima');
  await page.press('#chatInput', 'Enter');
  await clickConfirm(page, 'ok', { timeout: 15_000 });
  await expect(page.locator('[data-elimina-mazzo]')).toHaveCount(0);
});
