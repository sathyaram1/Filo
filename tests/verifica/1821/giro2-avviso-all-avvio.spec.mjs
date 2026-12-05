// Verifica #1821 giro 2: il limite del mese finito in chat, Filo riavviato. L'avviso «il controllo AI dei siti è
// fermo» deve arrivare all'utente una volta, non essere segnato come detto mentre nessuna scheda può mostrarlo.

import { argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { _electron as electron, test, expect } from '@playwright/test';
import { rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TESTO = 'Il controllo AI dei siti è fermo';

test('limite finito in chat, Filo riavviato: l\'avviso che il controllo AI dei siti è fermo si vede', async () => {
  test.setTimeout(150_000);
  const userData = cartellaTemporanea('filo-1821-avvio-');
  const lancia = () => electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', FILO_TEST_ACCOLTO: '1' } });
  try {
    // Prima sessione: la chiave propria e un limite largo; poi la chat spende oltre un limite che l'utente aveva più basso.
    let app = await lancia();
    try {
      await primaFinestra(app);
      await app.evaluate(async () => {
        await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: 'sk-or-v1-prova1821' }, monthlyLimitEur: 50 });
        await globalThis.SN_COSTS.record({ action: 'filo_chat', provider: 'openrouter', model: 'x', usage: { costUsd: 3, keySource: 'own' }, usdToEur: 1 });
      });
      // Il limite basso scritto senza passare dal salvataggio delle impostazioni: com'era prima della spesa in chat.
      await app.evaluate(async () => {
        const S = globalThis.SN_STORAGE;
        await S.setSettings({ ...(await S.getSettings()), monthlyLimitEur: 1 });
      });
      expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).monthlyLimitEur)).toBe(1);
      expect(await app.evaluate(() => globalThis.SN_SAFEBROWSE.statoGiudizio().fermo)).toBe(false);
      expect(await app.evaluate(async () => globalThis.SN_STORAGE.getRaw('safebrowseGiudizioFermoDetto', null))).toBe(null);
    } finally {
      await chiudiApp(app);
    }

    // Seconda sessione: all'avvio Filo scopre che il giudizio è fermo.
    app = await lancia();
    try {
      const visti = [];
      const guarda = async () => {
        for (const w of app.windows()) {
          try { if (await w.locator('.sn-toast', { hasText: TESTO }).count()) visti.push(w.url()); } catch (_) {}
        }
        return visti.length;
      };
      await primaFinestra(app);
      await expect.poll(() => app.evaluate(() => globalThis.SN_SAFEBROWSE.statoGiudizio().fermo), { timeout: 15_000 }).toBe(true);
      // Segnato come detto: non tornerà più questo mese.
      await expect.poll(() => app.evaluate(async () => globalThis.SN_STORAGE.getRaw('safebrowseGiudizioFermoDetto', null)), { timeout: 10_000 }).not.toBe(null);
      // E l'utente l'ha visto?
      let all = 0;
      try { await expect.poll(guarda, { timeout: 12_000, intervals: [200] }).toBeGreaterThan(0); all = 1; } catch (_) {}
      await app.evaluate(async () => {
        await globalThis.SN_STORAGE.setRaw('safebrowseGiudizioFermoDetto', null);
        globalThis.SN_SAFEBROWSE._azzeraFermo();
        await globalThis.SN_SAFEBROWSE.controllaFermo();
      });
      let dopo = 0;
      try { await expect.poll(guarda, { timeout: 8_000, intervals: [200] }).toBeGreaterThan(0); dopo = 1; } catch (_) {}
      expect({ all, dopo }).toEqual({ all: 1, dopo: 1 });
    } finally {
      await chiudiApp(app);
    }
  } finally {
    rmSync(userData, { recursive: true, force: true });
  }
});
