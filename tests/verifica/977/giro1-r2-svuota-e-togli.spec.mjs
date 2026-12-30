// #977 giro 1, r2: una modifica chiesta insieme a «svuota la chat» si perde, e il lavoro della risposta dice fatta.
import { test, expect } from '../../fixtures/electron.mjs';
import { giriMazzi } from '../../helpers/mazziFinti.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';
import { mockScryfall, mazzo, leggi } from './aiuti.mjs';

test('r2 «togli Shock e svuota la chat» toglie Shock e poi chiede se svuotare', async ({ app, openTab }) => {
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const id = await mazzo(page, 'Prova');
  await giriMazzi(app, [{ toolCalls: [{ name: 'togli_carte', arguments: { carte: [{ nome: 'Shock' }] } }, { name: 'svuota_chat', arguments: {} }] }, { text: '' }]);
  await page.fill('#chatInput', 'togli shock e svuota la chat');
  await page.press('#chatInput', 'Enter');
  await clickConfirm(page, 'ok', { timeout: 15_000 });
  await expect(page.locator('.dk-msg-bot')).toHaveCount(0);
  expect((await leggi(page, id)).carte.map((c) => c.scryfall_id)).not.toContain('shock');
});
