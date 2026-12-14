// Config del banco delle prestazioni (#3182): la corsa sta fuori dalla suite e dalle prove importanti, e si lancia
// solo da scripts/banco.mjs. Le finestre si vedono: una nascosta o coperta disegna a scatti, e i tempi non dicono niente.
process.env.FILO_TEST_VISIBLE = '1';

const { default: base } = await import('../../playwright.config.js');
const { defineConfig } = await import('@playwright/test');
const { fileURLToPath } = await import('node:url');

const qui = (rel) => fileURLToPath(new URL(rel, import.meta.url));

export default defineConfig({
  ...base,
  testDir: qui('.'),
  testMatch: /\.corsa\.mjs$/,
  testIgnore: [],
  globalSetup: qui('../fixtures/prima-della-corsa.mjs'),
  retries: 0,
  workers: 1,
  // Il tetto vero lo tiene scripts/banco.mjs; questo ferma solo un Filo appeso.
  timeout: 3 * 60 * 60 * 1000,
  reporter: [['list']],
  outputDir: qui('../../test-results/banco'),
  use: { ...base.use, trace: 'off', actionTimeout: 30_000 },
});
