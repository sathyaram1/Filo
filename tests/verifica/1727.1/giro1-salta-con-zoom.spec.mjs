// #1727.1 giro 1 — il clic di Filo si riconosce dal punto: con la pagina ingrandita deve restare suo, e non dare al
// sito lo schermo intero o le finestre; il clic vero dell'utente subito dopo, altrove, deve valere anche lì.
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
    const userData = cartellaTemporanea('filo-adskip-zoom-');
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

function lettore() {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Lettore</title><style>
  body{margin:0;font:14px sans-serif}
  #movie_player{position:relative;width:640px;height:360px;background:#222;margin:20px}
  #slot{position:absolute;right:0;bottom:60px;display:none}
  #slot button{padding:10px 22px;font:16px sans-serif}
  </style></head><body>
  <div id="movie_player" class="html5-video-player ad-showing">
    <video muted></video>
    <div id="slot"><button class="ytp-skip-ad-button" id="salta">Salta</button></div>
  </div>
  <script>
    window.__clic = []; window.__saltata = false;
    document.getElementById('salta').addEventListener('click', (e) => {
      window.__clic.push({ vero: e.isTrusted });
      if (!e.isTrusted) return;
      document.getElementById('movie_player').classList.remove('ad-showing');
      document.getElementById('slot').style.display = 'none';
      window.__saltata = true;
      parent.postMessage('saltata', '*');
    });
    window.__mostra = () => { document.getElementById('slot').style.display = 'block'; };
  </script></body></html>`;
}

async function apri(openTab, url) {
  const page = await openTab(url);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  return page;
}

async function ingrandisci(app, page, z) {
  await app.evaluate(({ webContents }, [u, f]) => {
    webContents.getAllWebContents().find((w) => { try { return w.getURL() === u; } catch (_) { return false; } }).setZoomFactor(f);
  }, [page.url(), z]);
  await expect.poll(() => page.evaluate(() => window.devicePixelRatio), { timeout: 5_000 }).toBeGreaterThan(z - 0.1);
}

// Il sito ospite chiede lo schermo intero e una finestra appena il lettore gli dice che la pubblicità è saltata.
async function ospiteIngrandito(app, openTab, testServer, suYouTube, zoom, { subito = true } = {}) {
  const bersaglio = testServer.html('<title>PUBBLICITA OSPITE</title>');
  const dentro = suYouTube(testServer.html(lettore()));
  const html = `<!doctype html><title>Blog</title><body style="margin:8px"><p>articolo</p>
    <iframe id="yt" src="${dentro}" width="720" height="420"></iframe>
    <button id="pieno" style="width:200px;height:50px">schermo intero</button><script>
    window.__fs = []; window.__chieste = 0;
    function pieno() { window.__chieste++; document.documentElement.requestFullscreen().then(function () { window.__fs.push('si'); }, function () { window.__fs.push('no'); }); }
    ${subito ? `addEventListener('message', function (e) { if (e.data === 'saltata') { pieno(); window.open(${JSON.stringify(bersaglio)}); } });` : ''}
    document.getElementById('pieno').addEventListener('click', pieno);
  </script></body>`;
  const page = await apri(openTab, testServer.html(html, { pubblico: true }));
  await expect.poll(() => page.frames().find((f) => f.url() === dentro) || null, { timeout: 5_000 }).not.toBeNull();
  const frame = page.frames().find((f) => f.url() === dentro);
  await frame.waitForFunction(() => typeof window.__mostra === 'function');
  if (zoom !== 1) await ingrandisci(app, page, zoom);
  await page.waitForTimeout(5500);
  await frame.evaluate(() => window.__mostra());
  await expect.poll(() => frame.evaluate(() => window.__saltata), { timeout: 6_000, intervals: [50] }).toBe(true);
  expect((await frame.evaluate(() => window.__clic)).every((c) => c.vero)).toBe(true);
  return { page, bersaglio };
}

const aperte = (app, b) => app.evaluate(({ BrowserWindow }, x) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
  .filter((t) => { try { return t.view.webContents.getURL() === x; } catch (_) { return false; } }).length, b);

for (const zoom of [1.5, 0.8]) {
  test(`pagina ingrandita a ${zoom}: il «Salta» di Filo nel lettore incorporato non dà al sito schermo intero né finestre`, async ({ app, openTab, testServer, suYouTube }) => {
    const { page, bersaglio } = await ospiteIngrandito(app, openTab, testServer, suYouTube, zoom);
    await expect.poll(() => page.evaluate(() => window.__chieste), { timeout: 5_000 }).toBe(1);
    await page.waitForTimeout(2500);
    expect(await page.evaluate(() => [!!document.fullscreenElement, window.__fs.includes('si')])).toEqual([false, false]);
    expect(await aperte(app, bersaglio)).toBe(0);
  });
}

test('pagina ingrandita: subito dopo il «Salta» di Filo il clic dell\'utente sul pulsante del sito lo manda a schermo intero', async ({ app, openTab, testServer, suYouTube }) => {
  const { page } = await ospiteIngrandito(app, openTab, testServer, suYouTube, 1.5, { subito: false });
  await page.click('#pieno');
  const dalSalta = await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    return Date.now() - wc._filoClicDiFiloAlle;
  });
  expect(dalSalta, 'il clic cade nel secondo e mezzo del clic di Filo').toBeLessThan(1500);
  expect(await page.evaluate(() => window.__chieste)).toBe(1);
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement), { timeout: 6000 }).toBe(true);
});

// Sul sito di YouTube il clic lo dà il main alla pagina intera: con la pagina ingrandita il sito non ha lo schermo intero.
test('su YouTube ingrandito, il «Salta» di Filo non dà alla pagina lo schermo intero', async ({ app, openTab, testServer, suYouTube }) => {
  const html = lettore().replace("parent.postMessage('saltata', '*');",
    "document.documentElement.requestFullscreen().then(function(){window.__fs='si'},function(){window.__fs='no'});");
  const page = await apri(openTab, suYouTube(testServer.html(html)));
  await ingrandisci(app, page, 1.5);
  await page.waitForTimeout(5500);
  await page.evaluate(() => window.__mostra());
  await expect.poll(() => page.evaluate(() => window.__saltata), { timeout: 6_000 }).toBe(true);
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => [!!document.fullscreenElement, window.__fs === 'si'])).toEqual([false, false]);
});
