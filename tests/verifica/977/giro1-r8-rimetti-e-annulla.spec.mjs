// #977 giro 1, r8: dopo «Rimetti» nell'avviso, Ctrl+Z toglie di nuovo la carta invece di disfare la modifica di prima.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mockScryfall, mazzo, riga } from './aiuti.mjs';

const TASTO = process.platform === 'darwin' ? 'Meta' : 'Control';

test('r8 tolte Bolt e Shock, rimessa Shock dall\'avviso: annullare rimette Bolt e lascia Shock', async ({ app, openTab }) => {
  await mockScryfall(app);
  const page = await openTab('filo://decks/decks.html');
  await page.waitForLoadState('domcontentloaded');
  await mazzo(page, 'Prova');
  for (const id of ['bolt', 'shock']) {
    await riga(page, id).click({ button: 'right' });
    await menuDi(page).scegli('Rimuovi');
    await expect(riga(page, id)).toHaveCount(0);
  }
  await page.getByText('Rimetti', { exact: true }).last().click();
  await expect(riga(page, 'shock')).toBeVisible();
  await page.focus('#chatInput');
  await page.keyboard.press(`${TASTO}+z`);
  await expect(riga(page, 'bolt')).toBeVisible();
  await expect(riga(page, 'shock')).toBeVisible();
});
