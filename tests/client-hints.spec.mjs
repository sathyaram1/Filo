// I client hints come li manda Chrome: mai a un sito in chiaro (#1644), e quelli dettagliati che una pagina di accesso
// chiede con Accept-CH dalla richiesta dopo, coi valori che la pagina legge da navigator.userAgentData (#1616.3).
// Regole in src/main/services/clientHints.js.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

// L'Accept-CH della pagina di accesso di Google.
const ACCEPT_CH_GOOGLE = 'Sec-CH-UA-Arch, Sec-CH-UA-Bitness, Sec-CH-UA-Full-Version, Sec-CH-UA-Full-Version-List, Sec-CH-UA-Model, '
  + 'Sec-CH-UA-Platform-Version, Sec-CH-UA-WoW64, Sec-CH-UA-Form-Factors';
const BASE = ['sec-ch-ua', 'sec-ch-ua-mobile', 'sec-ch-ua-platform'];
const DETTAGLIATI = ['sec-ch-ua-arch', 'sec-ch-ua-bitness', 'sec-ch-ua-full-version', 'sec-ch-ua-full-version-list', 'sec-ch-ua-model',
  'sec-ch-ua-platform-version', 'sec-ch-ua-wow64', 'sec-ch-ua-form-factors'];

// Un sito che annota le intestazioni di ogni richiesta, per host e percorso.
async function sito(rispondi) {
  const viste = [];
  const server = createServer((req, res) => {
    viste.push({ host: String(req.headers.host || '').split(':')[0], url: req.url, h: { ...req.headers } });
    rispondi(req, res, server.address().port);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    port: server.address().port,
    viste,
    di: (host, inizio) => viste.find((v) => v.host === host && v.url.startsWith(inizio)),
    async chiudi() { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); },
  };
}

const html = (res, corpo, extra = {}) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...extra }); res.end(corpo); };

test('un sito in chiaro non riceve i client hints, né la pagina né le sue risorse; la macchina stessa in chiaro sì', async ({ app, openTab }) => {
  await app.evaluate(() => globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, rdap: null, ct: null, sandbox: null, llm: null }));
  const s = await sito((req, res, port) => {
    if (req.url.startsWith('/logo')) { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); res.end('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'); return; }
    html(res, `<title>CHIARO</title><img src="/logo.svg"><script>fetch('/dati').catch(function () {});</script>`, { 'Accept-CH': ACCEPT_CH_GOOGLE });
  });
  try {
    const chiaro = await openTab(`http://sito-pubblico.test:${s.port}/chiaro`);
    await expect.poll(() => !!(s.di('sito-pubblico.test', '/dati') && s.di('sito-pubblico.test', '/logo')), { timeout: 10_000 }).toBe(true);
    expect(await chiaro.evaluate(() => ({ sicuro: window.isSecureContext, uad: typeof navigator.userAgentData }))).toEqual({ sicuro: false, uad: 'undefined' });
    // Una seconda visita: un Accept-CH da un sito in chiaro non si ricorda.
    await chiaro.evaluate(() => fetch('/ancora').catch(() => {}));
    await expect.poll(() => !!s.di('sito-pubblico.test', '/ancora'), { timeout: 6_000 }).toBe(true);
    for (const inizio of ['/chiaro', '/logo', '/dati', '/ancora']) {
      const h = s.di('sito-pubblico.test', inizio).h;
      for (const nome of [...BASE, ...DETTAGLIATI]) expect(h[nome], `${inizio} porta ${nome}`).toBeUndefined();
    }

    await openTab(`http://127.0.0.1:${s.port}/locale`);
    await expect.poll(() => s.di('127.0.0.1', '/locale')?.h['sec-ch-ua'], { timeout: 6_000 }).toMatch(/"Chromium";v="\d+"/);
    const loc = s.di('127.0.0.1', '/locale').h;
    expect(loc['sec-ch-ua-mobile']).toBe('?0');
    expect(loc['sec-ch-ua-platform']).toMatch(/^"(Windows|macOS|Linux)"$/);
  } finally { await s.chiudi(); }
});

test('gli hint dettagliati chiesti dalla pagina di accesso partono dalla richiesta dopo, uguali a quelli che la pagina legge', async ({ openTab }) => {
  // Un'immagine da un'altra origine sicura (un'altra porta): lì gli hint dettagliati non si delegano.
  const altrove = await sito((req, res) => { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); res.end('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'); });
  const s = await sito((req, res) => {
    if (req.url.startsWith('/avanti')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{}'); return; }
    html(res, `<title>ACCESSO</title><img src="http://127.0.0.1:${altrove.port}/logo.svg"><p>email</p>`, { 'Accept-CH': ACCEPT_CH_GOOGLE });
  });
  try {
    const page = await openTab(`http://127.0.0.1:${s.port}/accesso`);
    await expect.poll(() => !!altrove.di('127.0.0.1', '/logo'), { timeout: 10_000 }).toBe(true);
    const t0 = Date.now();
    const valori = await page.evaluate(async () => {
      const v = await navigator.userAgentData.getHighEntropyValues(['architecture', 'bitness', 'model', 'platformVersion', 'fullVersionList', 'uaFullVersion', 'wow64', 'formFactors']);
      await fetch('/avanti', { method: 'POST', body: 'email' });
      return v;
    });
    const ms = Date.now() - t0;
    const avanti = s.di('127.0.0.1', '/avanti').h;
    const lista = valori.fullVersionList.map((b) => `"${b.brand}";v="${b.version}"`).join(', ');
    expect({
      arch: avanti['sec-ch-ua-arch'], bitness: avanti['sec-ch-ua-bitness'], full: avanti['sec-ch-ua-full-version'],
      lista: avanti['sec-ch-ua-full-version-list'], model: avanti['sec-ch-ua-model'], piattaforma: avanti['sec-ch-ua-platform-version'],
      wow64: avanti['sec-ch-ua-wow64'], forme: avanti['sec-ch-ua-form-factors'],
    }).toEqual({
      arch: `"${valori.architecture}"`, bitness: `"${valori.bitness}"`, full: `"${valori.uaFullVersion}"`, lista, model: `"${valori.model}"`,
      piattaforma: `"${valori.platformVersion}"`, wow64: valori.wow64 ? '?1' : '?0', forme: valori.formFactors.map((f) => `"${f}"`).join(', '),
    });
    expect(lista).toContain('"Chromium"');
    expect(lista).not.toContain('Google Chrome');
    for (const nome of BASE) expect(avanti[nome], nome).toBeTruthy();
    // Come in Chrome: la pagina che li chiede non li ha ricevuti, e un'altra origine nemmeno dopo.
    const prima = s.di('127.0.0.1', '/accesso').h;
    for (const nome of DETTAGLIATI) expect(prima[nome], `/accesso porta ${nome}`).toBeUndefined();
    await page.evaluate((u) => fetch(u, { mode: 'no-cors' }).catch(() => {}), `http://127.0.0.1:${altrove.port}/dopo`);
    await expect.poll(() => !!altrove.di('127.0.0.1', '/dopo'), { timeout: 6_000 }).toBe(true);
    for (const v of altrove.viste) for (const nome of DETTAGLIATI) expect(v.h[nome], `${v.url} di un'altra origine porta ${nome}`).toBeUndefined();
    console.log(`[misura] lettura dei valori e richiesta con gli hint dettagliati: ${ms} ms`);
  } finally { await s.chiudi(); await altrove.chiudi(); }
});
