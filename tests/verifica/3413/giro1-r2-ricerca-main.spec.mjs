// #3413, giro 1. Una ricerca fra 6.000 feedback non ferma il main, che smista l'input di tutte le finestre.
import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione, azzeraBattito, fermoMax } from '../../helpers/gestioneGrande.mjs';

test('r2 cercare fra 6.000 feedback non ferma il main', async () => {
  test.setTimeout(240_000);
  const userData = cartellaTemporanea('filo-ricerca-');
  const app = await avviaGrande(userData, gestioneGrande(6000, join(userData, 'documenti-finti.json')));
  try {
    const { page } = await apriGestione(app);
    const dormi = (ms) => page.evaluate((m) => new Promise((r) => setTimeout(r, m)), ms);
    await dormi(5000);
    await page.evaluate(() => document.getElementById('mgSearchToggle').click());
    const fermi = [];
    for (const q of ['scheda menu', 'tasto destro', 'finché', 'casella', 'zaffiro1234fine']) {
      await azzeraBattito(app);
      await page.evaluate((x) => window.__mgTest.runSearch(x), q);
      await expect(page.locator('#mgList .mg-item').first()).toBeVisible();
      fermi.push(await fermoMax(app));
      await dormi(500);
    }
    console.log(`[r2] main fermo per ricerca: ${fermi.join(', ')} ms`);
    // La mediana: una macchina carica allunga un colpo, non tutti.
    const mediana = fermi.slice().sort((a, b) => a - b)[2];
    expect(mediana, `main fermo ${fermi.join(', ')} ms`).toBeLessThan(100);
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
