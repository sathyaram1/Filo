// Verifica #3073 giro 3: esplorazione della sezione «In prova» (tastiera, due schede, clic in fretta, foto).
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');
mkdirSync(SHOTS, { recursive: true });
const pronta = (page) => page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
const nomeSalvato = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).menuIcone?.nome);
const riga = (page) => page.locator('#sec-in-prova .prova-riga[data-prova="riga-del-nome"]');

test('tastiera sulla tendina della riga', async ({ app, openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  await pronta(pref);
  const b = riga(pref).locator('.sn-select-button').first();
  await b.focus();
  await pref.keyboard.press('ArrowDown');
  await pref.keyboard.press('ArrowDown');
  await pref.keyboard.press('Enter');
  await expect.poll(() => nomeSalvato(app)).toBe('passaggio');
  await expect(pref.locator('#menuIconeNome')).toHaveValue('passaggio');
});

test('due schede di Preferenze restano allineate', async ({ app, openTab }) => {
  const a = await openTab('filo://preferences/preferences.html');
  await pronta(a);
  const b = await openTab('filo://preferences/preferences.html?b=1');
  await pronta(b);
  await riga(a).locator('.sn-select-button').first().click();
  await riga(a).locator('.sn-select-option', { hasText: 'Solo al passaggio' }).first().click();
  await expect.poll(() => nomeSalvato(app)).toBe('passaggio');
  await expect(riga(b).locator('select')).toHaveValue('passaggio');
  await expect(riga(b).locator('.sn-select-button').first()).toContainText('Solo al passaggio');
  await expect(b.locator('#menuIconeNome')).toHaveValue('passaggio');
});

test('clic in fretta: vince l\'ultimo', async ({ app, openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  await pronta(pref);
  const sel = riga(pref).locator('select');
  for (const v of ['passaggio', 'sempre', 'passaggio', 'sempre', 'passaggio']) {
    await sel.evaluate((s, v) => { s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, v);
  }
  await expect.poll(() => nomeSalvato(app)).toBe('passaggio');
  await pref.reload();
  await pronta(pref);
  await expect(riga(pref).locator('select')).toHaveValue('passaggio');
  await expect(riga(pref).locator('.sn-select-button').first()).toContainText('Solo al passaggio');
});

test('tasto destro sulla tendina della riga, e foto chiaro e scuro', async ({ app, openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  await pronta(pref);
  await pref.locator('#sec-in-prova').screenshot({ path: resolve(SHOTS, 'g3-in-prova-chiaro.png') });
  await pref.screenshot({ path: resolve(SHOTS, 'g3-pagina-chiaro.png') });
  await riga(pref).locator('.sn-select-button').first().click({ button: 'right' });
  await expect(menuDi(pref).principale).toBeVisible({ timeout: 8_000 });
  expect(await menuDi(pref).haVoce('Vai all\'impostazione')).toBe(true);
  await pref.screenshot({ path: resolve(SHOTS, 'g3-menu.png') });
  const nomi = await menuDi(pref).valuta(() => [...document.querySelectorAll('.sn-menu:not(.sn-menu-sub) .sn-menu-griglia [aria-label], .sn-menu:not(.sn-menu-sub) .sn-menu-griglia [title]')].map((e) => e.getAttribute('aria-label') || e.title));
  console.log('VOCI', JSON.stringify(nomi));
  await pref.keyboard.press('Escape');
  await riga(pref).hover();
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  await pref.waitForTimeout(800);
  console.log('TEMA', await pref.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor]));
  await pref.locator('#sec-in-prova').screenshot({ path: resolve(SHOTS, 'g3-in-prova-scuro.png') });
  const avanzate = pref.locator('#menuIconeNome').locator('xpath=..');
  await avanzate.scrollIntoViewIfNeeded();
  await avanzate.screenshot({ path: resolve(SHOTS, 'g3-avanzate-scuro.png') });
});
