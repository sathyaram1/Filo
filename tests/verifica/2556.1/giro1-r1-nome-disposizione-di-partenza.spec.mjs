// Verifica #2556.1, giro 1: «Disposizione di partenza» nel tasto destro della home è registrata come «Torna».
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('r1 «Disposizione di partenza» si spiega per quello che fa, e in Preferenze la sua combinazione ha il suo nome', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  const menu = menuDi(page);
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.locator('#tieni .dash-carta[data-chiave="editor"] .dash-carta-togli').click({ force: true });
  await expect(page.locator('#tieni .dash-carta[data-chiave="editor"]')).toHaveCount(0);
  await page.locator('#altroPiu').click({ button: 'right' });
  await menu.locator('.sn-menu-row-btn[aria-label^="Disposizione di partenza"]').click({ button: 'right' });
  await expect(menu.sottomenu).toBeVisible();
  const spiega = await menu.sottomenu.innerText();
  await menu.sottomenu.locator('.sn-menu-combinazione').click();
  await menu.tastiera.press('Alt+U');
  await expect.poll(async () => Object.values((await app.evaluate(() => globalThis.SN_STORAGE.getSettings())).combinazioni || {})).toContain('Alt+U');
  const pref = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  const riga = pref.locator('#scorciatoieFilo .sc-riga', { hasText: 'U' }).last();
  await expect.soft(riga).toContainText(/partenza/i);
  expect.soft(spiega).not.toContain('Torna a dov\'eri prima');
});
