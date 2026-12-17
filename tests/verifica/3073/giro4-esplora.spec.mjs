// #3073 giro 4: esplorazione della sezione «In prova» (tastiera, due schede, hover, tema scuro).
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');
mkdirSync(SHOTS, { recursive: true });

const pronta = (page) => page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
const nomeSalvato = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).menuIcone?.nome);
const riga = (page) => page.locator('#sec-in-prova .prova-riga[data-prova="riga-del-nome"]');

test('tastiera sulla tendina della riga in prova', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const pref = await openTab('filo://preferences/preferences.html');
  await pronta(pref);
  const btn = riga(pref).locator('.sn-select-button').first();
  await btn.focus();
  await expect(btn).toBeFocused();
  await pref.keyboard.press('Enter');
  await pref.keyboard.press('ArrowDown');
  await pref.keyboard.press('Enter');
  await expect.poll(() => nomeSalvato(app), { timeout: 5000 }).toBe('passaggio');
  await expect(pref.locator('#menuIconeNome')).toHaveValue('passaggio');
});

test('due schede Preferenze: la riga in prova di una segue il cambio nell\'altra', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const a = await openTab('filo://preferences/preferences.html');
  await pronta(a);
  const b = await openTab('filo://preferences/preferences.html');
  await pronta(b);
  await riga(b).locator('.sn-select-button').first().click();
  await riga(b).locator('.sn-select-option', { hasText: 'Solo al passaggio' }).first().click();
  await expect.poll(() => nomeSalvato(app)).toBe('passaggio');
  await expect(riga(a).locator('select')).toHaveValue('passaggio', { timeout: 8000 });
  await expect(riga(a).locator('.sn-select-button').first()).toContainText('Solo al passaggio');
  await expect(a.locator('#menuIconeNome')).toHaveValue('passaggio');
});

test('hover e aspetto, chiaro e scuro', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const pref = await openTab('filo://preferences/preferences.html');
  await pronta(pref);
  await riga(pref).locator('.prova-domanda').hover();
  await pref.waitForTimeout(1500);
  await pref.screenshot({ path: resolve(SHOTS, 'giro4-in-prova-hover.png') });
  await riga(pref).locator('.sn-select-button').first().click();
  await pref.waitForTimeout(400);
  await pref.screenshot({ path: resolve(SHOTS, 'giro4-in-prova-aperta.png') });
  await pref.keyboard.press('Escape');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  await pref.waitForTimeout(1200);
  await pref.screenshot({ path: resolve(SHOTS, 'giro4-in-prova-scuro.png') });
});
