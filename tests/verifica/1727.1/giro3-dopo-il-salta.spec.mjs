// #1727.1 giro 3 — subito dopo il «Salta» di Filo, i clic dell'utente sulle strade che la segnalazione elenca contano:
// lo schermo intero del lettore incorporato stesso e la copia chiesta col clic dal sito ospite.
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
    const userData = cartellaTemporanea('filo-adskip-g3-');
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
    const base = new URL(testServer.origin);
    const srv = createHttpsServer({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
      const inoltro = richiestaHttp({ host: base.hostname, port: base.port, path: req.url, method: req.method, headers: req.headers }, (r) => {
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

// Il lettore finto di YouTube, col suo pulsante dello schermo intero in basso a sinistra, lontano dal «Salta».
const LETTORE = `<!doctype html><html><head><meta charset="utf-8"><title>Lettore</title><style>
  body{margin:0;font:14px sans-serif}
  #movie_player{position:relative;width:640px;height:360px;background:#222;margin:20px}
  #slot{position:absolute;right:0;bottom:60px;display:none}
  #slot button{padding:10px 22px;font:16px sans-serif}
  #fs{position:absolute;left:10px;bottom:10px;padding:8px 14px}
  </style></head><body>
  <div id="movie_player" class="html5-video-player ad-showing">
    <video muted></video>
    <div id="slot"><button class="ytp-skip-ad-button" id="salta">Salta</button></div>
    <button id="fs">schermo intero</button>
  </div>
  <script>
    window.__clic = []; window.__saltata = false; window.__fs = [];
    document.getElementById('salta').addEventListener('click', (e) => {
      window.__clic.push({ vero: e.isTrusted });
      if (!e.isTrusted) return;
      document.getElementById('movie_player').classList.remove('ad-showing');
      document.getElementById('slot').style.display = 'none';
      window.__saltata = true; window.__saltataAlle = Date.now();
    });
    document.getElementById('fs').addEventListener('click', () => {
      document.documentElement.requestFullscreen().then(() => window.__fs.push('si'), () => window.__fs.push('no'));
    });
    window.__mostra = () => { document.getElementById('slot').style.display = 'block'; };
  </script></body></html>`;

const OSPITE = (src) => `<!doctype html><title>Blog</title><body style="margin:8px"><p>articolo</p>
  <div style="position:relative;width:724px;height:424px">
    <iframe id="yt" src="${src}" width="720" height="420" allow="fullscreen" allowfullscreen></iframe>
  </div>
  <button id="copia" style="width:200px;height:50px">copia il link</button>
  <script>
    window.__copie = [];
    document.getElementById('copia').addEventListener('click', () => {
      navigator.clipboard.writeText('link del blog').then(() => window.__copie.push('si'), (e) => window.__copie.push('no:' + e.name));
    });
  </script></body>`;

async function saltata(openTab, testServer, suYouTube) {
  const dentro = suYouTube(testServer.html(LETTORE));
  const page = await openTab(testServer.html(OSPITE(dentro), { pubblico: true }));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  await expect.poll(() => page.frames().find((f) => f.url() === dentro) || null, { timeout: 5_000 }).not.toBeNull();
  const frame = page.frames().find((f) => f.url() === dentro);
  await frame.waitForFunction(() => typeof window.__mostra === 'function');
  // Il gesto di Playwright che apre la scheda deve essere scaduto.
  await page.waitForTimeout(5500);
  await frame.evaluate(() => window.__mostra());
  await expect.poll(() => frame.evaluate(() => window.__saltata), { timeout: 6_000, intervals: [50] }).toBe(true);
  expect((await frame.evaluate(() => window.__clic)).every((c) => c.vero)).toBe(true);
  return { page, frame };
}

test('subito dopo il «Salta» di Filo, il pulsante dello schermo intero del lettore stesso risponde al primo clic', async ({ openTab, testServer, suYouTube }) => {
  const { frame } = await saltata(openTab, testServer, suYouTube);
  await frame.locator('#fs').click();
  const dopo = await frame.evaluate(() => Date.now() - window.__saltataAlle);
  expect(dopo, 'il clic cade nel secondo e mezzo dopo il «Salta»').toBeLessThan(1500);
  await expect.poll(() => frame.evaluate(() => !!document.fullscreenElement), { timeout: 6000 }).toBe(true);
  expect(await frame.evaluate(() => window.__fs)).toEqual(['si']);
});

test('subito dopo il «Salta» di Filo, la copia chiesta col clic dal sito ospite riesce al primo clic', async ({ openTab, testServer, suYouTube }) => {
  const { page, frame } = await saltata(openTab, testServer, suYouTube);
  await page.locator('#copia').click();
  const dopo = await frame.evaluate(() => Date.now() - window.__saltataAlle);
  expect(dopo, 'il clic cade nel secondo e mezzo dopo il «Salta»').toBeLessThan(1500);
  await expect.poll(() => page.evaluate(() => window.__copie), { timeout: 6000 }).toEqual(['si']);
});

test('controllo: senza nessun «Salta», la copia chiesta col clic dal sito ospite riesce', async ({ openTab, testServer, suYouTube }) => {
  const dentro = suYouTube(testServer.html(LETTORE));
  const page = await openTab(testServer.html(OSPITE(dentro), { pubblico: true }));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  await page.waitForTimeout(5500);
  await page.locator('#copia').click();
  await expect.poll(() => page.evaluate(() => window.__copie), { timeout: 6000 }).toEqual(['si']);
});
