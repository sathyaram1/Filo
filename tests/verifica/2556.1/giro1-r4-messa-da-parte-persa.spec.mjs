// Verifica #2556.1, giro 1: chiusa una carta di sinistra dopo l'azzeramento, un secondo azzeramento butta le carte dell'utente.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('r4 chiusa solo una carta di sinistra, «Rimetti le mie carte» ridà ancora la disposizione fatta a mano', async ({ app }) => {
  test.setTimeout(60_000);
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  const menu = menuDi(page);
  const editor = page.locator('#tieni .dash-carta[data-chiave="editor"]');
  const crediti = page.locator('#accade .dash-carta[data-tipo="crediti"]');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await expect(crediti).toBeVisible();
  await editor.locator('.dash-carta-togli').click({ force: true });
  await expect(editor).toHaveCount(0);
  const scegli = async (nome) => {
    await page.locator('#altroPiu').click({ button: 'right' });
    await expect(menu.principale).toBeVisible();
    if (!(await menu.haVoce(nome))) { await page.keyboard.press('Escape'); return false; }
    await menu.scegli(nome);
    return true;
  };
  expect(await scegli('Disposizione di partenza')).toBe(true);
  await expect(editor).toHaveCount(1);
  await crediti.click({ button: 'right' });
  await menu.scegli(menu.locator('.sn-menu-griglia .sn-menu-row-btn[aria-label^="Togli"]').first());
  await expect(crediti).toHaveCount(0);
  await scegli('Disposizione di partenza');
  await expect(editor).toHaveCount(1);
  expect(await scegli('Rimetti le mie carte')).toBe(true);
  await expect(editor, 'l\'Editor l\'avevo tolto io').toHaveCount(0);
});
