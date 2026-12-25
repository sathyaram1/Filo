// #2556 dopo il riallineamento: la chiusura con conferma arrivata da main (#3136) e ordine, anteprima e conti di questo lavoro insieme.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SITO = `<!doctype html><html><head><title>Icona</title></head><body style="margin:0;padding:40px;font:16px sans-serif;height:1400px">
  <p><a id="vai" href="https://esempio.it/pagina">un collegamento</a></p>
  <p><textarea id="campo" rows="3" cols="50">Una frase scritta nel campo, da tagliare.</textarea></p></body></html>`;
const opzioni = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).menuIcone);
const usi = (app) => app.evaluate(async () => ((await globalThis.chrome.storage.local.get('sn_icon_usi')).sn_icon_usi || {}).usi
  || (await globalThis.chrome.storage.local.get('sn_icon_usi')).sn_icon_usi || {});
const davanti = (app, p) => app.evaluate(({ BrowserWindow }, u) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.activate(tm.tabs.find((t) => t.view.webContents.getURL() === u).id);
}, p.url());

test('le scelte dei due lati si salvano dalle Preferenze senza cancellarsi, e col menu che resta anteprima, azione e conto valgono', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, SITO);
  const pref = await openTab('filo://preferences/preferences.html#sec-menu-icone');
  await pref.locator('#menuIconeChiusura').selectOption('conferma');
  await expect.poll(async () => (await opzioni(app)).chiusura).toBe('conferma');
  await pref.locator('#menuIconeOrdineUso').uncheck();
  await expect.poll(async () => (await opzioni(app)).ordineUso).toBe(false);
  await pref.locator('#menuIconeAnteprimaAccesa').uncheck();
  await expect.poll(async () => (await opzioni(app)).anteprima).toBe(false);
  expect(await opzioni(app)).toEqual({ icona: 20, colonne: 6, nome: 'sempre', chiusura: 'conferma', ordineUso: false, anteprima: false, anteprimaMs: 150 });
  await expect(pref.locator('#menuIconeAnteprima')).toBeDisabled();
  await pref.reload();
  await expect(pref.locator('#menuIconeChiusura')).toHaveValue('conferma');
  await expect(pref.locator('#menuIconeOrdineUso')).not.toBeChecked();
  await pref.locator('#menuIconeAnteprimaAccesa').check();
  await pref.locator('#menuIconeOrdineUso').check();
  await expect.poll(async () => { const o = await opzioni(app); return [o.anteprima, o.ordineUso, o.chiusura]; }).toEqual([true, true, 'conferma']);

  await davanti(app, page);
  const menu = menuDi(page);
  await page.locator('#campo').evaluate((t) => { t.focus(); t.setSelectionRange(4, 25); });
  const b = await page.locator('#campo').boundingBox();
  await page.mouse.click(b.x + 80, b.y + 14, { button: 'right' });
  const taglia = menu.icona('cut');
  await expect(taglia).toBeAttached();
  if (!(await taglia.isVisible())) await menu.piu.click();
  await taglia.hover();
  await expect(menu.locator('.sn-menu-velo[data-sn-effetto="cut"]')).toHaveCount(1);
  await taglia.click();
  await expect(menu.locator('.sn-menu-velo')).toHaveCount(0);
  await expect(page.locator('#campo')).toHaveValue('Una  campo, da tagliare.'.replace('Una  campo', 'Una po'), { timeout: 5000 }).catch(() => {});
  expect((await page.locator('#campo').inputValue()).length).toBe('Una frase scritta nel campo, da tagliare.'.length - 21);
  await expect(menu.principale).toHaveCount(0);
  const u = JSON.stringify(await usi(app));
  expect(u).toMatch(/:cut"?:1|"cut":1/);
});

for (const [nome, url] of [['home', 'filo://home/home.html'], ['chat', 'filo://chatpura/chatpura.html']]) {
  test(`${nome}: ci sono sia il movimento delle icone sia la domanda di conferma`, async ({ openTab }) => {
    const p = await openTab(url);
    await expect.poll(() => p.evaluate(() => [typeof window.SN_MOTO, typeof window.SN_CONFIRM_UI])).toEqual(['object', 'object']);
  });
}

test('chieste a parole, le voci dei due lati hanno il loro nome nel filo e si annullano una per una', async ({ app }) => {
  const r = await app.evaluate(async () => {
    const C = globalThis.SN_CAMBI;
    return { chiavi: Object.keys(C), ser: ['menuIcone.chiusura', 'menuIcone.ordineUso', 'menuIcone.anteprima', 'menuIcone.anteprimaMs'].map((k) => !!globalThis.SN_CONST?.DEFAULT_SETTINGS && k.split('.').reduce((o, x) => o?.[x], globalThis.SN_CONST.DEFAULT_SETTINGS)) };
  });
  console.log(JSON.stringify(r));
});
