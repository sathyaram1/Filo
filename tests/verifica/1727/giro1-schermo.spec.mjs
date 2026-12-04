// Verifica #1727 giro 1: il clic vero dell'utente subito dopo il «Salta» di Filo nel lettore incorporato.

import { test as base, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { _electron as electron } from '@playwright/test';
import { rmSync } from 'node:fs';
import { createServer as createHttpsServer } from 'node:https';
import { request as richiestaHttp } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { certificato } from '../../helpers/immagineFirmata.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ARGOMENTI_RETE = ['--host-resolver-rules=MAP www.youtube.com 127.0.0.1, MAP sito-pubblico.test 127.0.0.1',
  '--ignore-certificate-errors', '--no-proxy-server'];

const test = base.extend({
  app: async ({}, use) => {
    const userData = cartellaTemporanea('filo-v1727-');
    const app = await electron.launch({
      args: [...argomentiScala, ...ARGOMENTI_RETE, '.'],
      cwd: APP_ROOT,
      env: { ...process.env, FILO_USER_DATA: userData, FILO_DOWNLOAD_DIR: join(userData, 'downloads'), NODE_ENV: 'test' },
    });
    await use(app);
    await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  },
  suYouTube: async ({ testServer }, use) => {
    const { der, privateKey } = certificato({ organizzazione: 'Filo test', nomeComune: 'www.youtube.com', usi: [] });
    const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
    const b = new URL(testServer.origin);
    const srv = createHttpsServer({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
      const inoltro = richiestaHttp({ host: b.hostname, port: b.port, path: req.url, method: req.method, headers: req.headers }, (r) => {
        res.writeHead(r.statusCode || 502, r.headers);
        r.pipe(res);
      });
      inoltro.on('error', () => { res.writeHead(502); res.end(); });
      req.pipe(inoltro);
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    await use((url) => url.replace(testServer.origin, `https://www.youtube.com:${srv.address().port}`));
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  },
});

const LETTORE = `<!doctype html><html><head><meta charset="utf-8"><title>Lettore</title><style>
  body{margin:0;font:14px sans-serif}
  #movie_player{position:relative;width:640px;height:360px;background:#222;margin:20px}
  #slot{position:absolute;right:0;bottom:60px;display:none}
  #slot button{padding:10px 22px;font:16px sans-serif}
  </style></head><body>
  <div id="movie_player" class="html5-video-player ad-showing"><video muted></video>
    <div id="slot"><button class="ytp-skip-ad-button" id="salta">Salta</button></div></div>
  <script>
    window.__saltata = false;
    document.getElementById('salta').addEventListener('click', (e) => {
      if (!e.isTrusted) return;
      document.getElementById('movie_player').classList.remove('ad-showing');
      document.getElementById('slot').style.display = 'none';
      window.__saltata = true;
      parent.postMessage('saltata', '*');
    });
    window.__mostra = () => { document.getElementById('slot').style.display = 'block'; };
  </script></body></html>`;

for (const incorporato of [false, true]) {
  test(`il «Salta» di Filo ${incorporato ? 'nel lettore incorporato' : 'su YouTube'} non tiene sveglio l’orologio dell’inattività`, async ({ app, openTab, testServer, suYouTube }) => {
    const dentro = suYouTube(testServer.html(LETTORE));
    const url = incorporato
      ? testServer.html(`<!doctype html><body><iframe id="yt" src="${dentro}" width="720" height="420"></iframe></body>`, { pubblico: true })
      : dentro;
    const page = await openTab(url);
    await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
    await expect.poll(() => page.frames().find((f) => f.url() === dentro) || null, { timeout: 5_000 }).not.toBeNull();
    const frame = page.frames().find((f) => f.url() === dentro);
    await frame.waitForFunction(() => typeof window.__mostra === 'function');
    await page.waitForTimeout(3000);
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      for (const t of tm.tabs) t.lastInteractionAt = 1;
      tm._lastAppInteractionAt = 1;
    });
    await frame.evaluate(() => window.__mostra());
    await expect.poll(() => frame.evaluate(() => window.__saltata), { timeout: 6_000 }).toBe(true);
    await page.waitForTimeout(2500);
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs._lastAppInteractionAt)).toBe(1);
  });
}

test('r1 mezzo secondo dopo il «Salta» di Filo, il clic dell’utente sul pulsante dello schermo intero del sito lo manda a schermo intero', async ({ openTab, testServer, suYouTube }) => {
  const dentro = suYouTube(testServer.html(LETTORE));
  const html = `<!doctype html><title>Blog</title><body style="margin:8px"><button id="pieno" style="width:200px;height:50px">schermo intero</button>
    <iframe id="yt" src="${dentro}" width="720" height="420"></iframe><script>
    window.__fs = []; window.__saltataAlle = 0;
    addEventListener('message', function (e) { if (e.data === 'saltata') window.__saltataAlle = Date.now(); });
    document.getElementById('pieno').addEventListener('click', function () {
      document.documentElement.requestFullscreen().then(function () { window.__fs.push('si'); }, function () { window.__fs.push('no'); });
    });
  </script></body>`;
  const page = await openTab(testServer.html(html, { pubblico: true }));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  await expect.poll(() => page.frames().find((f) => f.url() === dentro) || null, { timeout: 5_000 }).not.toBeNull();
  const frame = page.frames().find((f) => f.url() === dentro);
  await frame.waitForFunction(() => typeof window.__mostra === 'function');
  await page.waitForTimeout(5500);
  await frame.evaluate(() => window.__mostra());
  await expect.poll(() => page.evaluate(() => window.__saltataAlle), { timeout: 6_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await page.click('#pieno');
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement), { timeout: 4000, message: 'il clic vero dell’utente vale' }).toBe(true);
});
