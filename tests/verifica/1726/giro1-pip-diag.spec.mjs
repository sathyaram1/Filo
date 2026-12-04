// Esplorazione: la finestra Picture-in-Picture di documento si apre in Filo?

import { test, expect, _electron as electron } from '@playwright/test';
import { rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { argomentiScala } from '../../helpers/scala.mjs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('DIAG pip si apre', async () => {
  test.setTimeout(60_000);
  const server = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><p>pagina</p>'); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const origine = `http://127.0.0.1:${server.address().port}`;
  const userData = cartellaTemporanea('filo-verifica-1726-pip-');
  const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  try {
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `${origine}/p`);
    await expect.poll(() => Boolean(app.windows().find((w) => w.url().startsWith(origine))), { timeout: 10_000 }).toBe(true);
    const esito = await app.evaluate(({ webContents }, u) => {
      const wc = webContents.getAllWebContents().find((w) => w.getURL().startsWith(u));
      return wc.executeJavaScript(`(async () => { try { const w = await documentPictureInPicture.requestWindow({ width: 300, height: 200 }); return 'aperta:' + typeof w.document; } catch (e) { return 'rifiuto:' + e.name + ':' + e.message; } })()`, true);
    }, origine);
    console.log('ESITO', esito);
    expect(esito).toBe('aperta:object');
  } finally {
    await chiudiApp(app);
    server.close();
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});
