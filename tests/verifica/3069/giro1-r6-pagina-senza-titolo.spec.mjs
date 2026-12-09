// Verifica #3069, giro 1: sul tasto destro di una pagina senza titolo la riga del nome a riposo dice comunque la
// pagina (il suo sito), non resta vuota.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('r6 a riposo la riga di una pagina senza titolo non è vuota', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><html><head></head>
  <body style="margin:0;padding:40px;font:16px sans-serif;height:1600px"><p id="p">un paragrafo qualunque</p></body></html>`);
  expect(await page.title()).toBe('');
  const menu = menuDi(page);
  await page.locator('#p').click({ button: 'right' });
  await expect(menu.locator('.sn-menu-griglia')).toBeVisible();
  await page.waitForTimeout(250);
  await menu.principale.screenshot({ path: 'tests/.shots/v3069-r6-pagina.png' });
  const r = await menu.valuta(() => {
    const n = document.querySelector('.sn-menu:not(.sn-menu-sub) .sn-menu-nome');
    return { testo: n ? n.textContent.trim() : null, visibile: !!(n && n.getClientRects().length) };
  });
  await page.keyboard.press('Escape');
  expect(r.visibile).toBe(true);
  expect(r.testo).not.toBe('');
});
