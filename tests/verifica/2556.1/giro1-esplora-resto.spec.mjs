import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SHOTS = resolve('tests/.shots/v');
mkdirSync(SHOTS, { recursive: true });
const cella = (page, id) => page.locator(`#altro .dash-altro-griglia.vista > .dash-altro-cella:has(> [data-id="${id}"])`);
const destra = (page) => page.locator('#tieni .dash-carta').evaluateAll((els) => els.map((n) => n.dataset.chiave).join(','));
const posti = (page) => page.evaluate(() => [...document.querySelectorAll('#altro .dash-altro-griglia.vista > .dash-altro-cella[data-cella]')].map((c) => c.querySelector(':scope > [data-id]')?.dataset.id || '-').join(','));
const premi = (app, keyCode, modifiers) => app.evaluate(({ BrowserWindow }, o) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
  wc.focus();
  wc.sendInputEvent({ type: 'keyDown', ...o }); wc.sendInputEvent({ type: 'keyUp', ...o });
}, { keyCode, modifiers });
const comb = (app, c) => app.evaluate(async (_e, c) => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: c }, { scelta: true }); }, c);
const L = (...a) => console.log(...a.map((x) => typeof x === 'string' ? x : JSON.stringify(x)));

test('home: Indietro a combinazione, siti e timer nel frattempo, elenco Preferenze', async ({ app, openTab }) => {
  test.setTimeout(150_000);
  await homeIntera(app);
  const page = await home(app); await page.reload();
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1000);
  const menu = menuDi(page);
  await page.locator('#tieni .dash-carta[data-chiave="editor"] .dash-carta-togli').click({ force: true });
  await page.waitForTimeout(400);
  const mia = await destra(page);
  await comb(app, { '@back': 'Alt+J' });
  await page.locator('#altroPiu').hover(); await premi(app, 'J', ['alt']); await page.waitForTimeout(800);
  L('@back sul +:', await destra(page) === mia ? 'carte intatte' : 'CARTE AZZERATE', page.url());
  // dal menu della home: data alla voce Disposizione di partenza
  const p2 = await home(app);
  await p2.locator('#altroPiu').click({ button: 'right' });
  await menu.locator('.sn-menu-row-btn[aria-label^="Disposizione di partenza"]').click({ button: 'right' });
  await menu.sottomenu.locator('.sn-menu-combinazione').click();
  await menu.tastiera.press('Alt+u'); await p2.waitForTimeout(1800);
  L('salvata', await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).combinazioni));
  await p2.keyboard.press('Escape'); await p2.waitForTimeout(300);
  const pref = await openTab('filo://preferences/preferences.html#sec-scorciatoie');
  L('Preferenze:', (await pref.locator('#scorciatoieFilo').innerText()).replace(/\n+/g, ' | '));
  const attesa = pref.locator('#menuIconeAnteprima');
  const t = pref.locator('#tabPreviewRitardo');
  L('attesa abilitata', await attesa.isEnabled(), await attesa.inputValue(), 'schede', await t.isEnabled());
  await app.evaluate(() => globalThis.__filoHandlers.executeFiloAction({ type: 'IMPOSTA_PREFERENZA', chiave: 'menu_icone_anteprima', valore: 'spenta' }, { confirmed: true }));
  await pref.waitForTimeout(600);
  L('spenta a parole, pagina aperta: abilitata', await attesa.isEnabled(), await attesa.inputValue());
  await attesa.scrollIntoViewIfNeeded(); await pref.screenshot({ path: join(SHOTS, 'pref-attesa.png') });
  L('css', await attesa.evaluate((e) => { const c = getComputedStyle(e); return [c.opacity, c.color, c.cursor, c.backgroundColor]; }), 'title', await pref.locator('label[for="menuIconeAnteprima"]').getAttribute('title'));
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ theme: 'dark' })); await pref.waitForTimeout(400);
  await pref.screenshot({ path: join(SHOTS, 'pref-attesa-scuro.png') });
  L('impostazioni schede', await app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); return Object.fromEntries(Object.entries(s).filter(([k]) => /preview|anteprim/i.test(k))); }));
  await pref.locator('#sec-anteprima-attesa').scrollIntoViewIfNeeded();
  const casella = pref.locator('label:has-text("Mostra l\'anteprima al passaggio del mouse") input');
  L('casella schede', await casella.count(), await casella.isChecked());
  await casella.click(); await pref.waitForTimeout(500);
  L('schede: abilitata dopo il clic', await t.isEnabled(), 'casella', await casella.isChecked());
  await pref.locator('#sec-anteprima-attesa').scrollIntoViewIfNeeded(); await pref.screenshot({ path: join(SHOTS, 'pref-attesa-schede.png') });
});

test('home: collegamento e timer aggiunti dopo l azzeramento restano; riavvio', async ({ app }) => {
  test.setTimeout(120_000);
  await homeIntera(app);
  const page = await home(app); await page.reload();
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(1000);
  const menu = menuDi(page);
  await page.locator('#tieni .dash-carta[data-chiave="editor"] .dash-carta-togli').click({ force: true });
  await page.waitForTimeout(400);
  const voce = (n) => menu.locator(`.sn-menu-row-btn[aria-label^="${n}"]`).first();
  await page.locator('#altroPiu').click({ button: 'right' }); await voce('Disposizione').click(); await page.waitForTimeout(500);
  L('azzerata', await posti(page));
  // aggiunge un sito trascinandolo o dal servizio vero
  const S = await app.evaluate(async () => { const k = Object.keys(globalThis).filter((x) => /BARRA|SITI/i.test(x)); return k; });
  L('servizi', S);
  await page.locator('#altroPiu').click({ button: 'right' }); await voce('Aggiungi').click(); await page.waitForTimeout(400);
  await page.keyboard.type('https://nuovo.example.org'); await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  L('con sito', await posti(page)); await page.screenshot({ path: join(SHOTS, 'home-sito.png') });
  await app.evaluate(async () => { await globalThis.__filoHandlers.executeFiloAction({ type: 'IMPOSTA_TIMER', minuti: 10, etichetta: 'pasta' }, { confirmed: true }).catch(() => {}); });
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  L('sinistra', await page.locator('#accade .dash-carta').evaluateAll((n) => n.map((x) => x.dataset.tipo)));
  await page.locator('#altroPiu').click({ button: 'right' }); await voce('Rimetti').click(); await page.waitForTimeout(700);
  L('rimesse', await destra(page), await posti(page), 'piu', await page.locator('#altroPiu').innerText());
  L('sinistra', await page.locator('#accade .dash-carta').evaluateAll((n) => n.map((x) => x.dataset.tipo)));
  // griglia piena:
});
