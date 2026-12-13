// Diagnosi temporanea #1055.1: si toglie prima della consegna.
import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const GRIGLIA = '#altro .dash-altro-griglia.vista';
const collegamento = (page, nome) => page.locator(`${GRIGLIA} .dash-altro-app[data-collegamento][aria-label="${nome}"]`);
const postoDi = (page, nome) => collegamento(page, nome).evaluate((b) => Number(b.closest('.dash-altro-cella').dataset.cella));

for (const scelta of ['copia', 'rinomina-uguale', 'rinomina']) {
  test(`home: trascino dopo ${scelta}`, async ({ app }) => {
    const page = await home(app);
    await page.locator('#altroPiu').click({ button: 'right' });
    await menuDi(page).scegli('Aggiungi sito…');
    await page.locator('.dash-collegamento-campo input').fill('example.org');
    await page.keyboard.press('Enter');
    await expect(collegamento(page, 'example.org')).toBeVisible();
    await collegamento(page, 'example.org').click({ button: 'right' });
    let nome = 'example.org';
    if (scelta === 'copia') await menuDi(page).scegli('Copia l\'indirizzo');
    else {
      await menuDi(page).scegli('Rinomina…');
      if (scelta === 'rinomina') { nome = 'Esempio'; await page.locator('.dash-collegamento-campo input').fill(nome); }
      await page.keyboard.press('Enter');
    }
    await expect(menuDi(page).pannelli).toHaveCount(0);
    await expect(collegamento(page, nome)).toBeVisible();
    await page.waitForTimeout(500);
    await collegamento(page, nome).dragTo(page.locator(`${GRIGLIA} .dash-altro-app[data-id="cerca"]`));
    await page.waitForTimeout(500);
    console.log('POSTO', scelta, await postoDi(page, nome));
  });
}
