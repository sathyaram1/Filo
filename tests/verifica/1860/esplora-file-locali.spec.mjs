// Esplorazione: un file del computer aperto in una scheda, sul motore con la fila dei fusibili del pacchetto.
import { test, expect } from '@playwright/test';
import { cpSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { argomentiScala } from '../../helpers/scala.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const require = createRequire(import.meta.url);
const APP_ROOT = resolve(import.meta.dirname, '..', '..', '..');

async function motoreFusibili(dir) {
  const bin = require('electron');
  const relativo = readFileSync(join(dirname(require.resolve('electron/package.json')), 'path.txt'), 'utf8').trim();
  const dist = bin.slice(0, bin.length - relativo.length);
  const copia = join(dir, 'motore');
  cpSync(dist, copia, { recursive: true, verbatimSymlinks: true });
  const { flipFuses, FuseVersion, FuseV1Options } = await import('@electron/fuses');
  await flipFuses(join(copia, relativo), {
    version: FuseVersion.V1,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
  });
  return join(copia, relativo);
}

for (const fusibile of [false, true]) {
  test(`file locale in una scheda, fusibile ${fusibile ? 'acceso' : 'spento'}`, async () => {
    test.setTimeout(180_000);
    const dir = cartellaTemporanea('esplora-file-');
    try {
      const eseguibile = fusibile ? await motoreFusibili(dir) : require('electron');
      const cartella = join(dir, 'doc');
      cpSync(join(APP_ROOT, 'assets', 'icons'), cartella, { recursive: true });
      writeFileSync(join(cartella, 'nota.html'), '<!doctype html><title>Nota</title><p id="t">nota locale</p><img id="i" src="icon-1024.png"><iframe id="f" src="altra.html"></iframe><script>fetch("altra.html").then(r=>r.text()).then(t=>{document.title="fetch-ok:"+t.length}).catch(e=>{document.title="fetch-ko"})</script>');
      writeFileSync(join(cartella, 'altra.html'), '<p>altra</p>');
      const userData = join(dir, 'ud');
      const app = await electron.launch({
        executablePath: eseguibile,
        args: [...argomentiScala, '.'],
        cwd: APP_ROOT,
        env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test', FILO_DOWNLOAD_DIR: join(userData, 'dl') },
      });
      try {
        const shell = await primaFinestra(app);
        await shell.waitForLoadState('domcontentloaded');
        const url = pathToFileURL(join(cartella, 'nota.html')).href;
        await expect.poll(() => app.evaluate(({ webContents }) => webContents.getAllWebContents().some((w) => w.getURL().startsWith('filo://newtab'))), { timeout: 20000 }).toBe(true);
        await app.evaluate(({ webContents }, u) => { webContents.getAllWebContents().find((w) => w.getURL().startsWith('filo://newtab')).loadURL(u).catch(() => {}); }, url);
        let esito = null;
        await expect.poll(async () => {
          esito = await app.evaluate(async ({ webContents }) => {
            const wc = webContents.getAllWebContents().find((w) => w.getURL().startsWith('file:') && w.getURL().endsWith('nota.html'));
            if (!wc) return { urls: webContents.getAllWebContents().map((w) => w.getURL()) };
            return wc.executeJavaScript(`({ testo: document.getElementById('t')?.textContent, img: document.getElementById('i')?.naturalWidth, titolo: document.title, frame: (() => { try { return document.getElementById('f').contentDocument?.body?.innerText } catch (e) { return 'cross:' + e.name } })() })`);
          });
          return esito && esito.titolo && esito.titolo !== 'Nota' ? esito : null;
        }, { timeout: 20000 }).toBeTruthy().catch((e) => { console.log('DIAG', JSON.stringify(esito)); throw e; });
        console.log(`fusibile ${fusibile}:`, JSON.stringify(esito));
        expect(esito.testo).toBe('nota locale');
        expect(esito.img).toBeGreaterThan(0);
      } finally { await app.close().catch(() => {}); }
    } finally { togliCartella(dir); }
  });
}
