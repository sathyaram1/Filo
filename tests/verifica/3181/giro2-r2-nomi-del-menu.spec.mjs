// Verifica #3181, giro 2, rilievo 2: le icone del menu del tasto destro hanno un nome dal codice, non finiscono tutte in
// «menu.altro».

import { test, expect } from '../../fixtures/electron.mjs';
import { superficieDelMenu, menuDi } from '../../helpers/menuContestuale.mjs';

test('r2 le icone del menu del tasto destro su una pagina si contano col loro nome, non come «altro»', async ({ openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await openTab(testServer.html('<title>T</title><p id="p" style="height:300px">testo</p><a id="a" href="https://example.com/">link</a>'));
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  await page.locator('#p').click({ button: 'right' });
  await expect(menuDi(page).principale).toBeVisible({ timeout: 8_000 });
  const nomi = await superficieDelMenu(page).evaluate(() => {
    const T = window.SN_CONTATORI_TEMPI;
    return [...document.querySelectorAll('.sn-menu:not(.sn-menu-sub) [data-sn-icon-id]')]
      .map((el) => [el.dataset.snIconId, T.elementoDi('menu', T.candidatoDi('menu', el))]);
  });
  expect(nomi.length).toBeGreaterThan(0);
  expect(nomi.filter(([, n]) => n === 'menu.altro').map(([id]) => id), 'icone senza nome').toEqual([]);
});
