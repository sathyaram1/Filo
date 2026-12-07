// #1310 — Il giudizio AI fermo dal limite di spesa del mese: la pagina Sicurezza lo dice anche quando il limite era già
// finito prima che un sito dubbio lo chiedesse (un riavvio, la spesa della chat), e alzare il limite salvandolo come fa
// la pagina Opzioni lo fa ripartire, come togliere la chiave propria per i crediti di Filo. L'avviso scoperto all'avvio
// arriva alla prima scheda. L'avviso e la prima fermata: tests/safebrowse-salti-e-passaggi.spec.mjs.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { _electron as electron } from '@playwright/test';
import { rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';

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
