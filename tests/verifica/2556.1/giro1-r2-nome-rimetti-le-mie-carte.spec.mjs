// Verifica #2556.1, giro 1: subito dopo l'azzeramento la voce che rimette le carte si legge solo «Rimetti».
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('r2 a carte azzerate, il puntatore sulla freccia dice che rimette le mie carte: dal «+» e dal vuoto', async ({ app }) => {
  test.setTimeout(60_000);
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  const menu = menuDi(page);
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.locator('#tieni .dash-carta[data-chiave="editor"] .dash-carta-togli').click({ force: true });
  await expect(page.locator('#tieni .dash-carta[data-chiave="editor"]')).toHaveCount(0);
  await page.locator('#altroPiu').click({ button: 'right' });
  await menu.scegli('Disposizione di partenza');
  await expect(page.locator('#tieni .dash-carta[data-chiave="editor"]')).toHaveCount(1);
  for (const dove of [page.locator('#altroPiu'), page.locator('#altro .dash-altro-griglia.vista > .dash-altro-cella').nth(18)]) {
    await dove.click({ button: 'right' });
    await menu.locator('.sn-menu-row-btn[aria-label="Rimetti le mie carte"]').hover();
    await expect.soft(menu.nome).toContainText('Rimetti');
    await expect.soft(menu.nome).toContainText('le mie carte', { timeout: 1500 });
    await page.keyboard.press('Escape');
    await expect(menu.locator('.sn-menu')).toHaveCount(0);
  }
});
