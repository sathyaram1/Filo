// Verifica #2795, giro 1: con la macchina carica (il pool dei thread di Node sempre occupato) chi guarda il file
// esportato appena compare deve trovarlo intero, non un archivio vuoto o a metà.

import { test, expect, aspettaFinestra, argomentiScala } from '../../fixtures/electron.mjs';
import { _electron as electron } from '@playwright/test';
import { createRequire } from 'node:module';
import { writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const require = createRequire(import.meta.url);
const { readExportZip } = require('../../../src/main/services/exportData.js');

test('a macchina carica il file esportato, appena compare, è già un archivio intero', async () => {
  const userData = cartellaTemporanea('filo-ver2795-');
  writeFileSync(join(userData, 'storage.json'), JSON.stringify({
    settings: { theme: 'dark' }, filo_memory: { PROFILO: 'Chi esporta sotto carico' },
  }), 'utf8');
  const dest = join(userData, 'backup.zip');
  const app = await electron.launch({
    args: [...argomentiScala, '.'], cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
  });
  try {
    await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); }, dest);
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    await shell.evaluate(() => window.filoShell.tabs.open('filo://security/'));
    const page = await aspettaFinestra(app, (w) => { try { return new URL(w.url()).hostname === 'security'; } catch (_) { return false; } }, 'la pagina Sicurezza non si è aperta');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('#sec-export-btn')).toBeVisible();

    // Lavori lunghi che occupano sempre tutti i thread del pool: ogni operazione sul disco aspetta il suo turno.
    await app.evaluate(() => {
      const crypto = process.mainModule.require('node:crypto');
      globalThis.__carico = true;
      const giro = () => { if (globalThis.__carico) crypto.pbkdf2('x', 'y', 400000, 32, 'sha256', giro); };
      for (let i = 0; i < 16; i++) giro();
    });

    await page.locator('#sec-export-btn').click();
    const fine = Date.now() + 30_000;
    while (!existsSync(dest) && Date.now() < fine) await new Promise((r) => setTimeout(r, 2));
    expect(existsSync(dest), 'l\'archivio è comparso').toBe(true);
    const letto = readExportZip(readFileSync(dest));
    expect(letto.data.filo_memory.PROFILO).toBe('Chi esporta sotto carico');
  } finally {
    try { await app.evaluate(() => { globalThis.__carico = false; }); } catch (_) {}
    try { await app.close(); } catch (_) {}
    rmSync(userData, { recursive: true, force: true });
  }
});
