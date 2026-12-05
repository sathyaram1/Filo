// Esplorazione (si cancella): i due toni dell'avviso del menu, tema chiaro e scuro.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi, superficieDelMenu } from '../../helpers/menuContestuale.mjs';

for (const tema of ['light', 'dark']) {
  test(`toni ${tema}`, async ({ openTab, testServer }) => {
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:24px;font:16px sans-serif">
      <p><a id="sicuro" href="https://paypa1.com/login">Accedi</a></p><p><a id="dubbio" href="https://apply.com/">Candidati</a></p>
      <p><a id="azione" href="https://example.com/x?action=delete&id=123456">Cancella</a></p></body></html>`);
    for (const id of ['sicuro', 'dubbio', 'azione']) {
      await page.locator('#' + id).click({ button: 'right' });
      const sup = superficieDelMenu(page);
      await sup.emulateMedia({ colorScheme: tema });
      const avviso = menuDi(page).locator('.sn-menu .sn-menu-link-warn');
      await expect(avviso).toBeVisible();
      await page.waitForTimeout(500);
      const c = await avviso.evaluate((el) => [getComputedStyle(el).color, el.dataset.tono]);
      console.log(tema, id, c);
      await sup.screenshot({ path: `tests/.shots/1816-tono-${tema}-${id}.png` });
      await page.keyboard.press('Escape');
      await expect(menuDi(page).locator('.sn-menu')).toHaveCount(0);
    }
  });
}
