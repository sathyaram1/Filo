// #2556 punto 4: premuti i tasti e già scritti sulla riga, chiudere subito il menu (o passare ad altro) butta la scelta
// senza dirlo. Alt+J non può essere l'inizio di niente di più probabile di sé stessa: chi la vede scritta la crede presa.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SITO = '<!doctype html><body style="margin:0;padding:40px;font:16px sans-serif"><p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p></body>';
const salvate = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).combinazioni || {});

test('r2 dal menu dell\'icona: Alt+J scritta sulla riga, clic fuori subito', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, SITO);
  const menu = menuDi(page);
  await page.locator('#vai').click({ button: 'right' });
  const icona = menu.icona('share');
  await expect(icona).toBeAttached();
  if (!(await icona.isVisible())) await menu.piu.click();
  await icona.click({ button: 'right' });
  await menu.sottomenu.locator('.sn-menu-combinazione').click();
  await expect(menu.sottomenu.locator('.sn-menu-combinazione')).toContainText('Premi i tasti');
  await menu.tastiera.press('Alt+J');
  await expect(menu.sottomenu.locator('.sn-menu-combinazione')).toContainText('Alt+J');
  await menu.mouse.click(900, 600);
  await expect(menu.locator('.sn-menu')).toHaveCount(0);
  await expect.poll(async () => (await salvate(app)).share, { timeout: 4000 }).toBe('Alt+J');
});

test('r2 in Preferenze: Alt+K scritta sul tasto, clic altrove subito', async ({ app, openTab }) => {
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { share: 'Alt+J' } }, { scelta: true }));
  const page = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  const riga = page.locator('#scorciatoieFilo [data-combinazione="share"]');
  await expect(riga).toContainText('Alt+J');
  await riga.locator('.sc-tasti').click();
  await page.keyboard.press('Alt+K');
  await expect(riga.locator('.sc-tasti')).toContainText('Alt+K');
  await page.locator('#sec-scorciatoie').click({ position: { x: 3, y: 3 } });
  await expect.poll(async () => (await salvate(app)).share, { timeout: 4000 }).toBe('Alt+K');
});
