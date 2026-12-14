// Config del banco delle prestazioni (#3182): la corsa sta fuori dalla suite e dalle prove importanti, e si lancia
// solo da scripts/banco.mjs. Le finestre si vedono: una nascosta o coperta disegna a scatti, e i tempi non dicono niente.
import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { usaSchermoDelLavoratore } from '../../scripts/lib/schermo-virtuale.mjs';

usaSchermoDelLavoratore();
delete process.env.FILO_HIDE_WINDOW;
process.env.FILO_TEST_ACCOLTO = '1';
process.env.FILO_RISERVA_NUOVA_SCHEDA = '0';
process.env.FILO_PREPARA_IMPOSTAZIONI = '0';

const qui = (rel) => fileURLToPath(new URL(rel, import.meta.url));

export default defineConfig({
  testDir: qui('.'),
  testMatch: /\.corsa\.mjs$/,
  globalSetup: qui('./prima-della-corsa.mjs'),
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  fullyParallel: false,
  // Il tetto vero lo tiene scripts/banco.mjs; questo ferma solo un Filo appeso.
  timeout: 3 * 60 * 60 * 1000,
  reporter: [['list']],
  outputDir: qui('../../test-results/banco'),
  use: { trace: 'off', actionTimeout: 30_000 },
});
