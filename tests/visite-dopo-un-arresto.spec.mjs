// Una pagina che si vede ma carica ancora è già una visita (#866.2, #1810): resta nel filo se si esce da Filo con le
// finestre aperte (Esci, Cmd+Q, il riavvio per un aggiornamento), se si chiude la finestra, e se Filo si interrompe di colpo.

import { expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { test } from '@playwright/test';
import { electron } from './helpers/electronAlTurno.mjs';
import { createServer } from 'node:http';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync } from 'node:fs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function lancia(userData) {
  const app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  await expect.poll(() => app.evaluate(() => !!globalThis.SN_IL_FILO), { timeout: 30_000 }).toBe(true);
  return { app, shell };
}

const MODI = {
  // L'uscita con le finestre ancora aperte: quella che aspetta il disco prima di andarsene.
  esci: (app) => app.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 0); }).catch(() => {}),
  finestra: (app) => app.evaluate(({ BrowserWindow }) => { setTimeout(() => { for (const w of BrowserWindow.getAllWindows()) w.close(); }, 0); }).catch(() => {}),
  arresto: (app) => {
    const pid = app.process().pid;
    if (process.platform === 'win32') { try { process.kill(pid, 'SIGKILL'); } catch (_) {} return; }
    try { process.kill(-pid, 'SIGKILL'); } catch (_) { try { process.kill(pid, 'SIGKILL'); } catch (_) {} }
  },
};

for (const [modo, chiudi] of Object.entries(MODI)) {
  test(`una pagina che carica ancora resta fra le visite: ${modo}`, async () => {
    test.setTimeout(120_000);
    const appese = new Set();
    const server = createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.write('<!doctype html><html><head><title>Pagina lenta</title></head><body><p>si vede ma carica ancora</p>');
      appese.add(res);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${server.address().port}/lenta-${modo}`;
    const userData = cartellaTemporanea('filo-visite-arresto-');
    try {
      let { app, shell } = await lancia(userData);
      await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
      await expect.poll(() => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some((w) => w.getURL() === u), url), { timeout: 20_000 }).toBe(true);
      await new Promise((r) => setTimeout(r, 3000));
      const uscita = new Promise((r) => app.process().once('exit', r));
      await chiudi(app);
      await Promise.race([uscita, new Promise((r) => setTimeout(r, 20_000))]);
      await chiudiApp(app);
      ({ app } = await lancia(userData));
      try {
        await expect.poll(async () => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).map((p) => p.url)),
          { timeout: 10_000 }).toEqual([url]);
      } finally { await chiudiApp(app); }
    } finally {
      for (const r of appese) { try { r.destroy(); } catch (_) {} }
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
      try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
    }
  });
}
