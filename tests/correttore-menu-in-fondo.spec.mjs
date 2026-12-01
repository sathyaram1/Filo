// #2782.2 — sotto l'ultima proposta del correttore il menu finisce: nessuna linea di separazione su una fascia vuota.
// Vale nel menu dentro la pagina e in quello dello strato sopra la scheda, che lo disegna con lo stesso codice.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi, paginaDelloStrato, statoDelloStrato } from './helpers/menuContestuale.mjs';

const CAMPO = `<!doctype html><body style="margin:0">
  <textarea id="ta" style="position:absolute;left:40px;top:40px;width:420px;height:80px;font:24px monospace;padding:10px">ciiao come stai</textarea></body>`;

async function menuSullaParola(app, openTab, testServer) {
  const page = await testServer.openReady(openTab, CAMPO);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await page.locator('#ta').click();
  const box = await page.locator('#ta').boundingBox();
  await page.mouse.click(box.x + 10 + 30, box.y + 10 + 14, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  // I suggerimenti del correttore nativo arrivano dopo l'apertura, come nell'app.
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.tabs.find((t) => t.id === tm.activeId).view.webContents.send('filo:broadcast', { type: '_spell:native', word: 'ciiao', suggestions: ['ciao', 'chiao'] });
  });
  await expect(menu.locator('.sn-menu-correction')).toBeVisible({ timeout: 5000 });
  await expect(menu.locator('.sn-menu-correction .sn-menu-label').first()).toHaveText('ciao');
  return { page, menu };
}

// Cosa c'è di visibile sotto la proposta, e quanto spazio resta fra lei e il bordo del menu.
async function sottoLaProposta(menu) {
  return menu.principale.evaluate((m) => {
    const proposta = m.querySelector(':scope > .sn-menu-correction');
    const dopo = [];
    for (let n = proposta.nextElementSibling; n; n = n.nextElementSibling) if (n.getClientRects().length) dopo.push(n.className);
    const separatori = [...m.querySelectorAll(':scope > .sn-menu-sep')].filter((s) => s.getClientRects().length).length;
    const st = getComputedStyle(m);
    const bordo = parseFloat(st.paddingBottom) + parseFloat(st.borderBottomWidth);
    return { dopo, separatori, fascia: Math.round(m.getBoundingClientRect().bottom - proposta.getBoundingClientRect().bottom - bordo) };
  });
}

test('il menu del correttore finisce con la proposta, senza linea né fascia vuota sotto', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const { page, menu } = await menuSullaParola(app, openTab, testServer);
  await expect.poll(() => sottoLaProposta(menu)).toEqual({ dopo: [], separatori: 0, fascia: 0 });
  await page.screenshot({ path: 'tests/.shots/correttore-menu-in-fondo.png' });
});

test.describe('nello strato sopra la scheda', () => {
  test.use({ stratoDelMenu: true });

  test('anche lì il menu del correttore finisce con la proposta', async ({ app, openTab, testServer }) => {
    test.setTimeout(60_000);
    const strato = await paginaDelloStrato(app);
    await expect.poll(async () => (await statoDelloStrato(app))?.pronta).toBe(true);
    const { menu } = await menuSullaParola(app, openTab, testServer);
    await expect.poll(() => sottoLaProposta(menu)).toEqual({ dopo: [], separatori: 0, fascia: 0 });
    await strato.screenshot({ path: 'tests/.shots/correttore-menu-in-fondo-strato.png' });
  });
});
