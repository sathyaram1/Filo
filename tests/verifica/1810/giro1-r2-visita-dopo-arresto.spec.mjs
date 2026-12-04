// Verifica #1810, giro 1, rilievo 2: una pagina aperta che sta ancora caricando non è sul disco finché non finisce
// (o passano quindici secondi): se Filo si interrompe di colpo in quel momento la visita è persa.

import { expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { _electron as electron, test } from '@playwright/test';
import { createServer } from 'node:http';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync } from 'node:fs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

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

test('r2 una pagina che carica ancora è già una visita anche se Filo si interrompe di colpo', async () => {
  test.setTimeout(120_000);
  const appese = new Set();
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.write('<!doctype html><html><head><title>Pagina lenta</title></head><body><p>si vede ma carica ancora</p>');
    appese.add(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/lenta`;
  const userData = cartellaTemporanea('filo-1810-');
  try {
    let { app, shell } = await lancia(userData);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    await expect.poll(() => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some((w) => w.getURL() === u), url), { timeout: 20_000 }).toBe(true);
    await new Promise((r) => setTimeout(r, 3000));
    const pid = app.process().pid;
    const uscita = new Promise((r) => app.process().once('exit', r));
    try { process.kill(-pid, 'SIGKILL'); } catch (_) { process.kill(pid, 'SIGKILL'); }
    await Promise.race([uscita, new Promise((r) => setTimeout(r, 20_000))]);
    await chiudiApp(app);
    ({ app } = await lancia(userData));
    try {
      await expect.poll(async () => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).map((p) => p.url)),
        { timeout: 10_000 }).toContain(url);
    } finally { await chiudiApp(app); }
  } finally {
    for (const r of appese) { try { r.destroy(); } catch (_) {} }
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});
