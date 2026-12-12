// #1261 giro 1, rilievo 2: un tetto scritto «0.500» (mezzo euro col punto all'inglese) diventa 500 €.
import { test, expect } from '../../fixtures/electron.mjs';

test('r2 il tetto «0.500» scritto nel campo resta mezzo euro, non cinquecento', async ({ openTab }) => {
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  const id = await page.evaluate(async () => {
    const { MSG } = window.SN_MSG;
    const c = await chrome.runtime.sendMessage({ type: MSG.DECKS_CREATE, nome: 'Piccolo' });
    const deck = window.SN_DECKS.setBudget(c.deck, 20);
    await chrome.runtime.sendMessage({ type: MSG.DECKS_UPDATE, deck });
    return deck.id;
  });
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await page.locator(`#deckGrid [data-deck-id="${id}"]`).click();
  await expect(page.locator('#commanderLine')).toContainText('Budget: 20 €');

  await page.click('#deckName');
  await page.locator('.dk-switcher .sn-select-option', { hasText: 'Budget' }).click();
  const campo = page.locator('#deckBudgetEdit');
  await campo.fill('0.500');
  await campo.press('Enter');
  await expect(page.locator('#commanderLine')).toContainText('Budget: 0,50 €');
});
