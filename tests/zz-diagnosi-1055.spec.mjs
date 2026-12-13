// Diagnosi temporanea #1055.1: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const GRIGLIA = '#altro .dash-altro-griglia.vista';
const collegamento = (page, nome) => page.locator(`${GRIGLIA} .dash-altro-app[data-collegamento][aria-label="${nome}"]`);
const postoDi = (page, nome) => collegamento(page, nome).evaluate((b) => Number(b.closest('.dash-altro-cella').dataset.cella));

for (const strato of [null, false]) {
  test.describe(`strato ${strato}`, () => {
    test.use({ stratoDelMenu: strato });
    test('home: ultimo posto, poi trascino', async ({ app }) => {
      const page = await home(app);
      const vuoto = page.locator(`${GRIGLIA} > .dash-altro-cella.vuota`).last();
      await vuoto.click({ button: 'right' });
      await menuDi(page).scegli('Aggiungi sito…');
      await page.locator('.dash-collegamento-campo input').fill('example.org');
      await page.keyboard.press('Enter');
      await expect(collegamento(page, 'example.org')).toBeVisible();
      await page.waitForTimeout(500);
      const b = await collegamento(page, 'example.org').boundingBox();
      console.log('BOX', strato, JSON.stringify(b), await postoDi(page, 'example.org'));
      await collegamento(page, 'example.org').dragTo(page.locator(`${GRIGLIA} .dash-altro-app[data-id="cerca"]`));
      await page.waitForTimeout(500);
      console.log('POSTO', strato, await postoDi(page, 'example.org'));
    });
  });
}
