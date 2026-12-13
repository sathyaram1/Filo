// Esplorazione della verifica di #3073: tasto destro sulla tendina della riga, due Preferenze aperte, aspetto, chat.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '../../.shots');
mkdirSync(SHOTS, { recursive: true });
const pronta = (page) => page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
const riga = (page) => page.locator('#sec-in-prova .prova-riga[data-prova="riga-del-nome"]');

test('tasto destro sulla tendina della riga', async ({ openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  await pronta(pref);
  await riga(pref).locator('.sn-select-button').first().click({ button: 'right' });
  const m = menuDi(pref);
  await expect(m.principale).toBeVisible({ timeout: 8000 });
  console.log('VOCI tendina:', JSON.stringify(await m.nomi()));
  await pref.keyboard.press('Escape');
  await riga(pref).locator('.prova-domanda').click({ button: 'right' });
  await expect(m.principale).toBeVisible({ timeout: 8000 });
  console.log('VOCI domanda:', JSON.stringify(await m.nomi()));
  await pref.keyboard.press('Escape');
  await pref.locator('#menuIconeNome').locator('xpath=..').locator('.sn-select-button').first().click({ button: 'right' });
  await expect(m.principale).toBeVisible({ timeout: 8000 });
  console.log('VOCI avanzate:', JSON.stringify(await m.nomi()));
});

test('due Preferenze aperte', async ({ app, openTab }) => {
  const a = await openTab('filo://preferences/preferences.html');
  await pronta(a);
  const b = await openTab('filo://preferences/preferences.html');
  await pronta(b);
  await riga(b).locator('.sn-select-button').first().click();
  await riga(b).locator('.sn-select-option', { hasText: 'Solo al passaggio' }).first().click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).menuIcone?.nome)).toBe('passaggio');
  await expect(riga(a).locator('select')).toHaveValue('passaggio');
  await expect(riga(a).locator('.sn-select-button')).toContainText('Solo al passaggio');
  await expect(a.locator('#menuIconeNome')).toHaveValue('passaggio');
});

test('aspetto chiaro, scuro, stretto', async ({ app, openTab }) => {
  const pref = await openTab('filo://preferences/preferences.html');
  await pronta(pref);
  await pref.locator('#sec-in-prova').screenshot({ path: resolve(SHOTS, 'v3073-chiaro.png') });
  await pref.screenshot({ path: resolve(SHOTS, 'v3073-pagina.png') });
  await riga(pref).locator('.prova-domanda').hover();
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  await pref.waitForTimeout(800);
  await pref.locator('#sec-in-prova').screenshot({ path: resolve(SHOTS, 'v3073-scuro.png') });
  await pref.setViewportSize({ width: 420, height: 700 }).catch(() => {});
  await pref.waitForTimeout(400);
  await pref.screenshot({ path: resolve(SHOTS, 'v3073-stretto.png') });
});

test('chiesto a Filo: cosa state provando?', async ({ app }) => {
  test.skip(!process.env.OPENROUTER_API_KEY, 'senza chiave');
  test.setTimeout(180_000);
  await app.evaluate(async (_e, k) => { await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: k } }); }, process.env.OPENROUTER_API_KEY);
  const page = await home(app);
  await chiedi(page, 'cosa state provando?');
  const url = async () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    return w._filoTabs.tabs.map((t) => { try { return t.view.webContents.getURL(); } catch (_) { return t.url; } });
  });
  let ok = false;
  for (let i = 0; i < 120 && !ok; i++) {
    const u = await url();
    ok = u.some((x) => /preferences\.html/.test(x));
    if (!ok) await page.waitForTimeout(1000);
  }
  console.log('SCHEDE:', JSON.stringify(await url()));
  console.log('RISPOSTA:', (await page.locator('body').innerText()).slice(-1500));
  expect(ok).toBe(true);
});
