import { test, expect } from '../../fixtures/electron.mjs';
import { apriHome, cella, nellElenco, posti, trascina } from './aiuti.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

for (const [via, posto] of [['scaricamenti', 19], ['cerca', 8]]) {
  test(`r1 i Mazzi lasciati sul posto vuoto ${posto} vanno lì, e le altre app restano ferme`, async ({ app }) => {
    const page = await apriHome(app);
    await cella(page, via).click({ button: 'right' });
    await menuDi(page).scegli('Togli dalla griglia');
    await expect(cella(page, via)).toHaveCount(0);
    const prima = await posti(page);
    await page.locator('#altroPiu').click();
    await expect(nellElenco(page, 'mazzi')).toBeVisible();
    await trascina(page, nellElenco(page, 'mazzi'), page.locator(`#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella="${posto}"]`));
    expect(await posti(page)).toEqual({ ...prima, mazzi: posto });
  });
}

test('r1 i Mazzi lasciati sulla batteria prendono il suo posto, come Memorie', async ({ app }) => {
  const page = await apriHome(app);
  await page.locator('#altroPiu').click();
  await expect(nellElenco(page, 'mazzi')).toBeVisible();
  await trascina(page, nellElenco(page, 'mazzi'), cella(page, 'batteria'));
  expect((await posti(page)).mazzi).toBe(2);
});
