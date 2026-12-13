// Verifica #1055.1 giro 1: sulle pagine di Filo il tasto destro apre il menu nello strato sopra la scheda, e un menu
// chiuso prima di comparire non ricompare nel documento come riserva (anche su una pagina di Filo).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi, paginaDelloStrato, statoDelloStrato } from '../../helpers/menuContestuale.mjs';

const MENU_NEL_DOCUMENTO = `(() => {
  const el = globalThis.SN_FILO_UI && globalThis.SN_FILO_UI._test.trova('.sn-menu');
  if (!el) return null;
  const b = el.getBoundingClientRect();
  return b.width > 0 && b.height > 0 ? { x: b.x, y: b.y, w: b.width, h: b.height } : null;
})()`;

async function strato(app) {
  const s = await paginaDelloStrato(app);
  await expect.poll(async () => (await statoDelloStrato(app))?.pronta).toBe(true);
  return s;
}

// Un punto di testo semplice della pagina: un titolo, o il primo paragrafo visibile.
async function puntoNeutro(page) {
  return page.evaluate(() => {
    const el = [...document.querySelectorAll('h1, h2, h3, p, label, span')].find((e) => {
      const b = e.getBoundingClientRect();
      return b.width > 20 && b.height > 6 && b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth
        && !e.closest('a, button, input, textarea, [contenteditable="true"]');
    });
    if (!el) return { x: Math.round(innerWidth / 2), y: Math.round(innerHeight / 2), chi: 'centro' };
    const b = el.getBoundingClientRect();
    return { x: Math.round(b.left + Math.min(10, b.width / 2)), y: Math.round(b.top + b.height / 2), chi: `${el.tagName} ${el.textContent.trim().slice(0, 30)}` };
  });
}

const PAGINE = [
  'filo://preferences/preferences.html',
  'filo://home/home.html',
  'filo://history/history.html',
  'filo://downloads/downloads.html',
  'filo://novita/novita.html',
];

for (const url of PAGINE) {
  test(`tasto destro su ${url}: il menu sta nello strato, non nel documento`, async ({ app, openTab }) => {
    const page = await openTab(url);
    await page.waitForLoadState('load');
    await strato(app);
    await page.waitForTimeout(800);
    const p = await puntoNeutro(page);
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto, { message: `strato chiuso dopo il tasto destro su ${p.chi}` }).toBe(true);
    await expect(menuDi(page).principale).toBeVisible();
    expect(await page.evaluate(MENU_NEL_DOCUMENTO)).toBeNull();
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await statoDelloStrato(app))?.aperto).toBe(false);
  });
}

test.describe('pagina di Filo, menu chiuso prima di comparire', () => {
  async function apriLento(app, page) {
    await app.evaluate(({ BrowserWindow }) => {
      const s = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.strato;
      s._pronta = () => new Promise((ok) => setTimeout(() => ok(true), 800));
    });
    const h2 = await page.locator('#sec-menu-icone h2').boundingBox();
    await page.mouse.click(h2.x + 10, h2.y + h2.height / 2, { button: 'right' });
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
      const m = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.strato.menu;
      return !!m && !m.pronto;
    })).toBe(true);
  }
  const attiva = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((x) => x.view.webContents.getURL() === u).id);
  }, url);

  async function preferenze(app, openTab) {
    const pref = await openTab('filo://preferences/preferences.html');
    await expect(pref.locator('#menuNelloStrato')).toBeChecked({ timeout: 15_000 });
    await strato(app);
    await pref.locator('#sec-menu-icone h2').scrollIntoViewIfNeeded();
    return pref;
  }

  test('con Esc', async ({ app, openTab }) => {
    const pref = await preferenze(app, openTab);
    await apriLento(app, pref);
    await pref.keyboard.press('Escape');
    await pref.waitForTimeout(2500);
    expect((await statoDelloStrato(app)).aperto).toBe(false);
    expect(await pref.evaluate(MENU_NEL_DOCUMENTO)).toBeNull();
    expect(await pref.evaluate(() => globalThis.SN_MENU.isOpen())).toBe(false);
  });

  test('passando a un\'altra scheda', async ({ app, openTab, testServer }) => {
    const altra = await testServer.openReady(openTab, '<!doctype html><body><p>altra</p></body>');
    const pref = await preferenze(app, openTab);
    await apriLento(app, pref);
    await attiva(app, altra.url());
    await pref.waitForTimeout(2500);
    expect((await statoDelloStrato(app)).aperto).toBe(false);
    await attiva(app, pref.url());
    await pref.waitForTimeout(300);
    expect(await pref.evaluate(MENU_NEL_DOCUMENTO)).toBeNull();
    expect(await pref.evaluate(() => globalThis.SN_MENU.isOpen())).toBe(false);
    expect((await statoDelloStrato(app)).aperto).toBe(false);
  });
});
