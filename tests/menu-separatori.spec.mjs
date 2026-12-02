// #2782.3 — una linea di separazione si vede solo fra due voci, nel menu del tasto destro e nei suoi sottomenu: la regola
// sta sulle voci disegnate, e l'elenco passa i separatori com'è. Nel documento di una pagina di Filo e nello strato.

import { createRequire } from 'node:module';
import { test, expect } from './fixtures/electron.mjs';
import { menuDi, paginaDelloStrato, statoDelloStrato } from './helpers/menuContestuale.mjs';

const { MONDO } = createRequire(import.meta.url)('../src/preload/mondo-esente.js');

// Linee in cima, doppie, subito sotto la griglia e in fondo, nel menu e nel sottomenu della freccetta.
const VOCI = `[
  { type: 'separator' },
  { type: 'item', label: 'Voce di prova', onClick() {} },
  { type: 'separator' }, { type: 'separator' },
  { type: 'inline', content: 'Primo' },
  { type: 'separator' }, { type: 'separator' },
  { type: 'inline', content: 'Secondo' },
  { type: 'separator' },
  { type: 'split', label: 'Varianti', onClick() {}, subItems: [
    { type: 'separator' }, { label: 'Uno', onClick() {} }, { type: 'separator' }, { type: 'separator' },
    { label: 'Due', onClick() {} }, { type: 'separator' },
  ] },
  { type: 'separator' },
]`;

// Quello che si vede nel pannello, dall'alto: «linea» per un separatore, «icone» per la griglia, il testo per il resto.
const aVista = (menu, pannello) => menu[pannello].evaluate((p) => [...p.children].filter((n) => n.getClientRects().length).map((n) => {
  if (n.classList.contains('sn-menu-sep')) return 'linea';
  if (n.classList.contains('sn-menu-griglia')) return 'icone';
  return (n.querySelector('.sn-menu-label') || n).textContent.trim();
}));

async function provaIlMenu(menu) {
  await expect(menu.principale).toBeVisible();
  await expect.poll(() => aVista(menu, 'principale')).toEqual(['icone', 'Primo', 'linea', 'Secondo', 'linea', 'Varianti']);
  await menu.locator('.sn-menu-split-arrow').click();
  await expect(menu.sottomenu).toBeVisible();
  await expect.poll(() => aVista(menu, 'sottomenu')).toEqual(['Uno', 'linea', 'Due']);
}

test('nel documento di una pagina di Filo le linee restano solo fra due voci, anche nel sottomenu', async ({ openTab }) => {
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1' && !!window.SN_MENU, null, { timeout: 10_000 });
  await page.evaluate(`SN_MENU.open({ x: 200, y: 120, items: ${VOCI} }); true`);
  const menu = menuDi(page);
  await provaIlMenu(menu);
  await page.screenshot({ path: 'tests/.shots/menu-separatori.png' });
});

test.describe('nello strato sopra la scheda', () => {
  test.use({ stratoDelMenu: true });

  test('anche lì le linee restano solo fra due voci, anche nel sottomenu', async ({ app, openTab, testServer }) => {
    test.setTimeout(60_000);
    const strato = await paginaDelloStrato(app);
    await expect.poll(async () => (await statoDelloStrato(app))?.pronta).toBe(true);
    const page = await testServer.openReady(openTab, '<!doctype html><body style="margin:0;height:600px">pagina</body>');
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
    // Il prossimo tasto destro apre queste voci, dal mondo dei content script: passano per la strada vera fino allo strato.
    await app.evaluate(({ BrowserWindow }, { u, mondo, codice }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const tab = tm.tabs.find((t) => t.view.webContents.getURL() === u);
      return tab.view.webContents.executeJavaScriptInIsolatedWorld(mondo, [{ code: codice }]);
    }, { u: page.url(), mondo: MONDO, codice: `(() => {
      const apri = SN_MENU.open;
      SN_MENU.open = (o) => { SN_MENU.open = apri; return apri({ ...o, items: ${VOCI} }); };
      return true;
    })()` });
    await page.mouse.click(300, 200, { button: 'right' });
    await provaIlMenu(menuDi(page));
    await strato.screenshot({ path: 'tests/.shots/menu-separatori-strato.png' });
  });
});
