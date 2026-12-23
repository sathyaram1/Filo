// Esplorazione, si cancella.
import { mkdirSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE, ricaricaSu } from '../../helpers/gestione.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

test('gestione predefiniti ed esclusi', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ theme: 'dark', apiKeys: { openrouter: 'sk-or-v1-mia' } }));
  const page = await openTab(GESTIONE);
  await page.addInitScript(() => {
    const fake = { apiKeysPresent: { openrouter: true, tavily: false }, safeBrowsingKeyPresent: false, modelRegistry: {}, models: {}, excludedProviders: ['Novita'] };
    const rt = window.chrome && window.chrome.runtime;
    const vero = rt.sendMessage.bind(rt);
    rt.sendMessage = async (msg) => (msg && msg.type === 'defaults_get' ? { ok: true, config: fake } : vero(msg));
  });
  const errori = [];
  page.on('pageerror', (e) => errori.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errori.push(m.text()); });
  await ricaricaSu(page, 'predefiniti');
  await expect(page.locator('#editor')).toBeVisible({ timeout: 8_000 });
  await page.waitForTimeout(1500);
  await page.locator('#excludedList').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/3239-esclusi.png` });
  console.log('ERRORI', JSON.stringify(errori));
  const testo = await page.evaluate(() => document.body.textContent.match(/.{0,60}(crediti|saldo).{0,60}/gi));
  console.log('TESTI', JSON.stringify(testo));
  const o = await openTab('filo://options/options.html');
  await o.waitForTimeout(2000);
  await o.screenshot({ path: `${SHOTS}/3239-opzioni.png`, fullPage: true });
  const p = await openTab('filo://preferences/preferences.html');
  await p.waitForTimeout(1500);
  await p.locator('h2', { hasText: /^(Uso di Filo|Crediti)$/ }).first().scrollIntoViewIfNeeded();
  await p.screenshot({ path: `${SHOTS}/3239-pref.png` });
});
