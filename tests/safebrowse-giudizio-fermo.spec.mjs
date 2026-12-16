// #1310 — Il giudizio AI fermo dal limite di spesa del mese: la pagina Sicurezza lo dice anche quando il limite era già
// finito prima che un sito dubbio lo chiedesse (un riavvio, la spesa della chat), e alzare il limite salvandolo come fa
// la pagina Opzioni lo fa ripartire, come togliere la chiave propria per i crediti di Filo. L'avviso scoperto all'avvio
// arriva alla prima scheda. L'avviso e la prima fermata: tests/safebrowse-salti-e-passaggi.spec.mjs.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { finestraDavanti } from './helpers/avvisiDellaBarra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const AVVISO = 'Il controllo AI dei siti è fermo';

// Il limite conta la chiave propria: qui l'utente ha la sua.
const spesaOltre = (app, limite, spesa) => app.evaluate(async (_e, { limite: l, spesa: s }) => {
  if (globalThis.SN_WALLET_MAIN) globalThis.SN_WALLET_MAIN.keySource = async () => 'own';
  await globalThis.SN_STORAGE.updateSettings({ monthlyLimitEur: l });
  await globalThis.SN_COSTS.record({ action: 'filo_chat', provider: 'openrouter', model: 'x', usage: { costUsd: s, keySource: 'own' }, usdToEur: 1 });
}, { limite, spesa });

test('limite del mese già finito, nessun sito dubbio aperto da quando Filo è partito: la pagina Sicurezza dice che il giudizio AI è fermo', async ({ app, openTab }) => {
  await spesaOltre(app, 1, 3);
  expect(await app.evaluate(async () => globalThis.SN_COSTS.isOverLimit(1))).toBe(true);
  const page = await openTab('filo://security/');
  await page.waitForSelector('#sec-safebrowse-llm', { timeout: 8000 });
  const riga = page.locator('#sec-safebrowse-llm-fermo');
  await expect(riga).toBeVisible({ timeout: 5000 });
  await expect(riga).toContainText('hai raggiunto il limite di spesa del mese');
});

test('il limite alzato e salvato come dalla pagina Opzioni fa ripartire il giudizio, e la pagina Sicurezza lo toglie', async ({ app, openTab }) => {
  await spesaOltre(app, 1, 3);
  const page = await openTab('filo://security/');
  await page.waitForSelector('#sec-safebrowse-llm', { timeout: 8000 });
  await expect(page.locator('#sec-safebrowse-llm-fermo')).toBeVisible({ timeout: 5000 });
  expect(await app.evaluate(() => globalThis.SN_SAFEBROWSE.statoGiudizio().fermo)).toBe(true);

  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'update_settings', settings: { monthlyLimitEur: 50 } }));
  await expect.poll(() => app.evaluate(() => globalThis.SN_SAFEBROWSE.statoGiudizio().fermo), { timeout: 5000 }).toBe(false);
  await expect(page.locator('#sec-safebrowse-llm-fermo')).toBeHidden();
});

test('fermo con la chiave propria, la chiave tolta per usare i crediti di Filo: il giudizio riparte come gli altri modelli', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: 'sk-or-v1-prova1821' }, monthlyLimitEur: 1 });
    await globalThis.SN_COSTS.record({ action: 'filo_chat', provider: 'openrouter', model: 'x', usage: { costUsd: 3, keySource: 'own' }, usdToEur: 1 });
  });
  const page = await openTab('filo://security/');
  await page.waitForSelector('#sec-safebrowse-llm', { timeout: 8000 });
  await expect(page.locator('#sec-safebrowse-llm-fermo')).toBeVisible({ timeout: 5000 });

  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'update_settings', settings: { apiKeys: { openrouter: '' } } }));
  await expect.poll(() => app.evaluate(() => globalThis.SN_SAFEBROWSE.statoGiudizio().fermo), { timeout: 5000 }).toBe(false);
  await expect(page.locator('#sec-safebrowse-llm-fermo')).toBeHidden();
  // La stessa risposta del controllo di spesa che decide le chiamate di tutti gli altri modelli.
  expect(await app.evaluate(async () => globalThis.SN_COSTS.isOverLimit((await globalThis.SN_STORAGE.getSettings()).monthlyLimitEur))).toBe(false);
});

test('limite finito in chat, Filo riavviato: l\'avviso che il controllo AI dei siti è fermo arriva alla prima scheda', async () => {
  test.setTimeout(150_000);
  const userData = cartellaTemporanea('filo-1821-avvio-');
  const lancia = () => electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', FILO_TEST_ACCOLTO: '1' } });
  try {
    let app = await lancia();
    try {
      await primaFinestra(app);
      await app.evaluate(async () => {
        await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: 'sk-or-v1-prova1821' }, monthlyLimitEur: 50 });
        await globalThis.SN_COSTS.record({ action: 'filo_chat', provider: 'openrouter', model: 'x', usage: { costUsd: 3, keySource: 'own' }, usdToEur: 1 });
        // Il limite basso scritto senza passare dal salvataggio: lo scopre solo il prossimo avvio.
        const S = globalThis.SN_STORAGE;
        await S.setSettings({ ...(await S.getSettings()), monthlyLimitEur: 1 });
      });
      expect(await app.evaluate(() => globalThis.SN_SAFEBROWSE.statoGiudizio().fermo)).toBe(false);
    } finally {
      await chiudiApp(app);
    }

    app = await lancia();
    try {
      const t0 = Date.now();
      // È un avviso di Filo: sta nella barra della finestra, non nel documento della pagina (#1509).
      const visto = async () => {
        for (const w of app.windows()) {
          try { if (await w.locator('.shell-notif', { hasText: AVVISO }).count()) return true; } catch (_) {}
        }
        return false;
      };
      await primaFinestra(app);
      await finestraDavanti(app, true);
      await expect.poll(() => app.evaluate(() => globalThis.SN_SAFEBROWSE.statoGiudizio().fermo), { timeout: 15_000 }).toBe(true);
      await expect.poll(visto, { timeout: 15_000, intervals: [200] }).toBe(true);
      console.log(`[misura] avviso del giudizio fermo dopo l'avvio: ${Date.now() - t0} ms`);
      // Detto quando si è visto nella finestra davanti: non si ripete più questo mese.
      await expect.poll(() => app.evaluate(() => globalThis.SN_STORAGE.getRaw('safebrowseGiudizioFermoDetto', null)), { timeout: 5000 }).not.toBe(null);
    } finally {
      await chiudiApp(app);
    }
  } finally {
    rmSync(userData, { recursive: true, force: true });
  }
});
