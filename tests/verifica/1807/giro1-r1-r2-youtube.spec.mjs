// Verifica #1807 giro 1: video aggiunti dal sito scrivendo HTML (innerHTML) e passaggio ad Manuale a pagina aperta.
import { test as base, expect } from '../../fixtures/electron.mjs';
import { createServer as createHttpsServer } from 'node:https';
import { certificato } from '../../helpers/immagineFirmata.mjs';

const YT = 'www.youtube.com';
const NC = 'www.youtube-nocookie.com';

base.use({ hostInPiu: [YT, NC], argomentiInPiu: ['--ignore-certificate-errors', '--no-proxy-server'] });

const LETTORE = `<!doctype html><meta charset="utf-8"><title>lettore</title><body><script>
window.__schermoIntero = document.fullscreenEnabled;
window.__autoplay = document.featurePolicy ? document.featurePolicy.allowsFeature('autoplay') : null;
</script></body>`;

const test = base.extend({
  youtube: async ({}, use) => {
    const { der, privateKey } = certificato({ organizzazione: 'Filo test', nomeComune: YT, usi: [] });
    const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
    const registro = [];
    const srv = createHttpsServer({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
      registro.push({ host: String(req.headers.host || '').split(':')[0], url: req.url });
      if (!/^\/embed\//.test(req.url)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(LETTORE);
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const porta = srv.address().port;
    await use({ embed: (id, q = '') => `https://${YT}:${porta}/embed/${id}${q}`, registro, di: (id) => registro.filter((r) => r.url.startsWith(`/embed/${id}`)) });
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  },
});

async function setMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="cookie-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="cookie-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

const nelRiquadro = (app, pezzo, codice) => app.evaluate(async ({ webContents }, [p, c]) => {
  for (const wc of webContents.getAllWebContents()) {
    const f = wc.mainFrame.framesInSubtree.find((x) => x.url.includes(p));
    if (f) return f.executeJavaScript(c).catch((e) => `errore: ${e.message}`);
  }
  return null;
}, [pezzo, codice]);

test('r1 innerHTML: il video aggiunto scrivendo HTML parte senza cookie e tiene i permessi di allow', async ({ app, openTab, testServer, youtube }) => {
  const page = await openTab(testServer.html('<!doctype html><title>Ricette</title><div id="box"></div><div id="box2"></div>'));
  await page.evaluate(([a, b]) => {
    document.getElementById('box').innerHTML = `<iframe width="320" height="180" allow="autoplay; fullscreen" src="${a}"></iframe>`;
    document.getElementById('box2').insertAdjacentHTML('beforeend', `<iframe width="320" height="180" allow="autoplay; fullscreen" src="${b}"></iframe>`);
  }, [youtube.embed('inn', '?autoplay=1'), youtube.embed('adj', '?autoplay=1')]);
  await expect.poll(() => [...youtube.di('inn'), ...youtube.di('adj')].length, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  await new Promise((r) => setTimeout(r, 1500));
  expect(youtube.di('inn').map((x) => x.host)).toEqual([NC]);
  expect(youtube.di('adj').map((x) => x.host)).toEqual([NC]);
  expect(await nelRiquadro(app, '/embed/inn', 'window.__schermoIntero'), 'innerHTML: schermo intero dato con allow').toBe(true);
  expect(await nelRiquadro(app, '/embed/adj', 'window.__schermoIntero'), 'insertAdjacentHTML: schermo intero dato con allow').toBe(true);
});

test('r2 Manuale a pagina aperta: i video aggiunti dopo restano su youtube.com', async ({ app, openTab, testServer, youtube }) => {
  const page = await openTab(testServer.html('<!doctype html><title>Notizie</title><p>x</p>'));
  await setMode(openTab, 'manual');
  await page.bringToFront();
  await page.evaluate(([a, b]) => {
    for (const s of [a, b]) { const f = document.createElement('iframe'); f.src = s; document.body.appendChild(f); }
  }, [youtube.embed('man', '?start=3'), youtube.embed('mjs', '?enablejsapi=1')]);
  await expect.poll(() => [...youtube.di('man'), ...youtube.di('mjs')].length, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  await new Promise((r) => setTimeout(r, 1000));
  expect(youtube.di('man').map((x) => x.host), 'semplice').toEqual([YT]);
  expect(youtube.di('mjs').map((x) => x.host), 'comandato').toEqual([YT]);
});
