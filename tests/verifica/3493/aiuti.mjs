// Aprire un file nel lettore, chiudere la sua scheda, e le parti della pagina che le prove del giro usano (#3493).
import { aspettaFinestra } from '../../fixtures/electron.mjs';
import { davanti, menuDi } from '../../helpers/menuContestuale.mjs';

const viste = new Set();

export async function apri(app, file) {
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, file);
  const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()) && !viste.has(w), `la scheda di ${file} non è nata`);
  viste.add(page);
  await page.waitForFunction(() => window.__filoCodice && window.__filoCodice.vista(), null, { timeout: 120_000 });
  await casella(page).waitFor({ state: 'visible', timeout: 15_000 });
  await davanti(app, page);
  return page;
}

export const casella = (page) => page.locator('.sn-sidebar-casella .sn-sidebar-input textarea');

export async function chiudi(app, page) {
  await app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    tm.closeTab(tm.tabs.find((x) => x.view.webContents.getURL() === u).id);
  }, page.url());
}

// I nomi delle voci che il tasto destro mostra davvero, anche quelle a icona.
export async function vociDelDestro(page, dove) {
  await dove.click({ button: 'right' });
  const menu = menuDi(page);
  await menu.locator('.sn-menu').first().waitFor();
  return menu.valuta(() => [...document.querySelectorAll('.sn-menu .sn-menu-row-btn, .sn-menu .sn-menu-item')]
    .filter((x) => !x.hidden).map((x) => x.getAttribute('aria-label') || x.textContent.trim()));
}
