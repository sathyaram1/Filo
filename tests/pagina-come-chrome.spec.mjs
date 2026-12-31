// L'accesso con Google in un Filo appena installato (#1616) e la passkey dal telefono (#1608): la pagina vede un
// window.chrome come in Chrome e la richiesta passkey condizionale resta in sospeso; il sito riceve i client hints onesti
// («Chromium», mai «Google Chrome») insieme al GPC, tranne le pagine di accesso dei provider noti, che il GPC non lo vedono.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

// Un sito che annota le intestazioni della prima richiesta di pagina di ogni host (le icone non contano).
async function sitoCheAnnota(html = '<title>HINTS</title><p>ok</p>') {
  const viste = new Map();
  const server = createServer((req, res) => {
    const host = String(req.headers.host || '').split(':')[0];
    if (!viste.has(host) && !/favicon/.test(req.url)) viste.set(host, { ...req.headers });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    port: server.address().port,
    url: `http://127.0.0.1:${server.address().port}/pagina`,
    viste,
    async chiudi() { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); },
  };
}

test('la pagina vede window.chrome pieno e la richiesta passkey condizionale resta in sospeso finché il sito non la annulla', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>CHROME</title><p>ok</p>');
  const r = await page.evaluate(async () => {
    const c = window.chrome || {};
    const ctrl = new AbortController();
    const richiesta = navigator.credentials.get({
      mediation: 'conditional', signal: ctrl.signal,
      publicKey: { challenge: new Uint8Array(32), rpId: location.hostname, allowCredentials: [], userVerification: 'preferred' },
    });
    const esito = await Promise.race([
      richiesta.then(() => 'risolta', (e) => `respinta: ${e.name}`),
      new Promise((res) => setTimeout(() => res('in sospeso'), 1500)),
    ]);
    ctrl.abort();
    const dopo = await richiesta.then(() => 'risolta', (e) => e.name);
    return {
      runtime: !!(c.runtime && typeof c.runtime.connect === 'function' && typeof c.runtime.sendMessage === 'function'),
      app: !!(c.app && typeof c.app.getIsInstalled === 'function'),
      tempi: typeof c.csi === 'function' && typeof c.loadTimes === 'function',
      nativa: c.runtime ? Function.prototype.toString.call(c.runtime.connect) : null,
      getNativa: Function.prototype.toString.call(navigator.credentials.get),
      getSulProto: !Object.prototype.hasOwnProperty.call(navigator.credentials, 'get'),
      esito, dopo,
    };
  });
  expect(r).toEqual({
    runtime: true, app: true, tempi: true,
    nativa: 'function connect() { [native code] }', getNativa: 'function get() { [native code] }', getSulProto: true,
    esito: 'in sospeso', dopo: 'AbortError',
  });
});

test('le funzioni che Filo sostituisce non si distinguono dalle native, nemmeno guardate da un riquadro vuoto creato dalla pagina', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>SEGNI</title><p>ok</p>');
  const r = await page.evaluate(() => {
    const f = document.createElement('iframe');
    document.body.appendChild(f);
    const fw = f.contentWindow;
    const suo = fw.Function.prototype.toString;
    const proprio = (fn) => Object.prototype.hasOwnProperty.call(fn, 'prototype');
    const out = {
      prototipi: [navigator.credentials.get, window.chrome.runtime.connect, window.chrome.csi, Function.prototype.toString, suo, WebSocket.prototype.send, EventTarget.prototype.addEventListener].map(proprio),
      dalRiquadro: [suo.call(navigator.credentials.get), suo.call(window.chrome.runtime.connect), suo.call(Function.prototype.toString), suo.call(WebSocket.prototype.send), suo.call(EventTarget.prototype.addEventListener)],
      dallaPagina: [WebSocket.prototype.send.toString(), Function.prototype.toString.call(WebSocket.prototype.send), WebSocket.prototype.send.length, WebSocket.prototype.send.name],
      prototipoDellaPagina: Function.prototype.toString.call(Function.prototype),
      leSueRestano: suo.call(fw.eval('(function mia(a) { return a; })')),
    };
    f.remove();
    return out;
  });
  expect(r).toEqual({
    prototipi: [false, false, false, false, false, false, false],
    dalRiquadro: ['function get() { [native code] }', 'function connect() { [native code] }', 'function toString() { [native code] }', 'function send() { [native code] }', 'function addEventListener() { [native code] }'],
    dallaPagina: ['function send() { [native code] }', 'function send() { [native code] }', 1, 'send'],
    prototipoDellaPagina: 'function () { [native code] }',
    leSueRestano: 'function mia(a) { return a; }',
  });
});

// #4485: il testo di una sottoclasse faceva rincorrere i toString di Filo all'infinito, e GitHub restava bloccato.
for (const pubblico of [true, false]) {
  test(`il testo di classi e sottoclassi è quello di Chrome e la pagina risponde, ${pubblico ? 'su un sito pubblico' : 'sul computer stesso'}`, async ({ openTab, testServer }) => {
    const dentro = testServer.html('<title>DENTRO</title><script>class Sua {}\nclass Figlia extends Sua {}</script>', { pubblico });
    const page = await testServer.openReady(openTab, `<title>CLASSI</title><iframe id="carico" src="${dentro}"></iframe>`, { pubblico });
    const esiti = page.evaluate(() => {
      const testo = Function.prototype.toString;
      const vuoto = document.body.appendChild(document.createElement('iframe')).contentWindow;
      const carico = document.getElementById('carico').contentWindow;
      const nato = vuoto.eval('class Sua {}\nclass Figlia extends Sua {}\n({ Sua, Figlia })');
      class A { static toString() { return 'della pagina'; } }
      class B extends A {}
      class C extends B {}
      class E extends HTMLElement {}
      class DiLa extends vuoto.HTMLElement {}
      const senza = Object.setPrototypeOf(function senza() {}, null);
      const giro = new Proxy(function () {}, { getPrototypeOf: () => giro });
      const nativo = (w, f) => w.Function.prototype.toString.call(f) === `function ${f.name}() { [native code] }`;
      const out = {
        pagina: [A, B, C, E, DiLa, senza].map((f) => testo.call(f)),
        nativi: [HTMLElement, Array.prototype.map, testo, window.chrome.csi, WebSocket.prototype.send].map((f) => nativo(window, f)),
        giro: testo.call(giro),
        dallaPagina: [nato.Sua, nato.Figlia, carico.eval('Figlia')].map((f) => testo.call(f)),
        dalRiquadro: [vuoto, carico].map((w) => [B, E].map((f) => w.Function.prototype.toString.call(f))),
        incroci: [vuoto, carico].flatMap((w) => [w.HTMLElement, w.Function.prototype.toString, w.chrome.csi, w.EventTarget.prototype.addEventListener, w.HTMLCanvasElement.prototype.toDataURL].map((f) => nativo(window, f))
          .concat([navigator.credentials.get, testo, window.chrome.csi, WebSocket.prototype.send].map((f) => nativo(w, f)))),
      };
      // Un sito che dà al riquadro il toString della pagina.
      carico.Function.prototype.toString = testo;
      vuoto.Function.prototype.toString = testo;
      out.prestato = [nato.Figlia, carico.eval('Figlia')].map((f) => testo.call(f));
      return out;
    });
    esiti.catch(() => {});
    let timer;
    const tetto = new Promise((r) => { timer = setTimeout(() => r('la pagina non risponde'), 10_000); });
    const r = await Promise.race([esiti, tetto]);
    clearTimeout(timer);
    const si = (n) => Array(n).fill(true);
    const [b, e] = ['class B extends A {}', 'class E extends HTMLElement {}'];
    expect(r).toEqual({
      pagina: ['class A { static toString() { return \'della pagina\'; } }', b, 'class C extends B {}', e, 'class DiLa extends vuoto.HTMLElement {}', 'function senza() {}'],
      nativi: si(5),
      giro: 'function () { [native code] }',
      dallaPagina: ['class Sua {}', 'class Figlia extends Sua {}', 'class Figlia extends Sua {}'],
      dalRiquadro: [[b, e], [b, e]],
      incroci: si(18),
      prestato: ['class Figlia extends Sua {}', 'class Figlia extends Sua {}'],
    });
  });
}

test('nella finestra incognito, sessione sempre nuova, la pagina riceve i client hints come in una scheda normale', async ({ app, shell }) => {
  const sito = await sitoCheAnnota('<title>INCOGNITO</title><p>ok</p>');
  try {
    await shell.evaluate(() => window.filoShell.openIncognito());
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
      return w && w._filoTabs ? w._filoTabs.tabs.length : 0;
    }), { timeout: 15_000 }).toBe(1);
    await app.evaluate(({ BrowserWindow }, u) => {
      BrowserWindow.getAllWindows().find((x) => x._filoIncognito)._filoTabs.openTab(u);
    }, sito.url);
    await expect.poll(() => sito.viste.get('127.0.0.1')?.['sec-ch-ua'], { timeout: 10_000 }).toMatch(/"Chromium";v="\d+"/);
    const h = sito.viste.get('127.0.0.1');
    expect(h['sec-ch-ua-mobile']).toBe('?0');
    expect(h['sec-ch-ua-platform']).toMatch(/^"(Windows|macOS|Linux)"$/);
  } finally { await sito.chiudi(); }
});

test('il sito riceve i client hints onesti, con la versione vera di Chromium, e il GPC', async ({ openTab }) => {
  const sito = await sitoCheAnnota();
  try {
    await openTab(sito.url);
    await expect.poll(() => sito.viste.get('127.0.0.1')?.['sec-ch-ua'], { timeout: 6_000 }).toMatch(/"Chromium";v="\d+"/);
    const h = sito.viste.get('127.0.0.1');
    const maggiore = /Chrome\/(\d+)\./.exec(h['user-agent'] || '')?.[1];
    expect(maggiore).toBeTruthy();
    expect(h['sec-ch-ua']).toContain(`"Chromium";v="${maggiore}"`);
    expect(h['sec-ch-ua']).not.toContain('Google Chrome');
    expect(h['sec-ch-ua-mobile']).toBe('?0');
    expect(h['sec-ch-ua-platform']).toMatch(/^"(Windows|macOS|Linux)"$/);
    expect(h['sec-gpc']).toBe('1');
    expect(h['user-agent']).not.toMatch(/Electron|filo\//i);
  } finally { await sito.chiudi(); }
});

// Host di accesso noti (src/shared/authPopup.js) che Electron apre ancora in http: la lista HSTS di Chromium cresce e un
// host che ci entra si apre solo in https (tests/fingerprint.spec.mjs), quindi la prova usa il primo che risponde.
const HOST_DI_ACCESSO = ['login.live.com', 'filo.auth0.com', 'filo.b2clogin.com'];

test.describe('pagina di accesso di un provider noto', () => {
  test.use({ hostInPiu: HOST_DI_ACCESSO });

  test('non riceve il GPC, né come header né come proprietà, mentre un sito qualunque sì', async ({ app, shell, openTab }) => {
    await app.evaluate(() => globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, rdap: null, ct: null, sandbox: null, llm: null }));
    const sito = await sitoCheAnnota('<title>Accedi</title><h1>Accesso</h1>');
    try {
      const normale = await openTab(sito.url);
      let host = null;
      for (const h of HOST_DI_ACCESSO) {
        await shell.evaluate((u) => window.filoShell.tabs.open(u), `http://${h}:${sito.port}/login`);
        if (await expect.poll(() => sito.viste.has(h), { timeout: 3_000 }).toBe(true).then(() => true, () => false)) { host = h; break; }
      }
      expect(host, `nessun host di accesso si apre più in http: ${HOST_DI_ACCESSO.join(', ')}`).not.toBeNull();
      await expect.poll(() => sito.viste.get('127.0.0.1')?.['sec-gpc'], { timeout: 6_000 }).toBe('1');
      const accessoH = sito.viste.get(host);
      expect(accessoH['sec-gpc']).toBeUndefined();
      // In chiaro verso un host che non è la macchina stessa, come Chrome, niente client hints (#1644).
      expect(accessoH['sec-ch-ua']).toBeUndefined();
      await expect.poll(() => normale.evaluate(() => navigator.globalPrivacyControl === true), { timeout: 6_000 }).toBe(true);
      const accesso = await aspettaFinestra(app, (w) => { try { return new URL(w.url()).hostname === host; } catch (_) { return false; } }, `la scheda su ${host} non si trova`);
      await accesso.waitForLoadState('load').catch(() => {});
      await accesso.waitForTimeout(400);
      expect(await accesso.evaluate(() => ({ gpc: navigator.globalPrivacyControl === true, chrome: !!(window.chrome && window.chrome.runtime) })))
        .toEqual({ gpc: false, chrome: true });
    } finally { await sito.chiudi(); }
  });

  // Come Google, che dalla pagina di accesso carica il suo programma da gstatic e le risorse da www.google.com.
  test('nemmeno gli script e le immagini che la pagina di accesso carica da altri host portano il GPC; il ritorno al sito sì', async ({ app, shell }) => {
    await app.evaluate(() => globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, rdap: null, ct: null, sandbox: null, llm: null }));
    const viste = [];
    const server = createServer((req, res) => {
      viste.push({ host: String(req.headers.host || '').split(':')[0], url: req.url, h: { ...req.headers } });
      const port = server.address().port;
      if (req.url.startsWith('/programma')) { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end(`location.href = 'http://127.0.0.1:${port}/ritorno';`); return; }
      if (req.url.startsWith('/logo')) { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); res.end('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(req.url.startsWith('/login')
        ? `<title>Accedi</title><img src="http://127.0.0.1:${port}/logo.svg"><script src="http://127.0.0.1:${port}/programma.js"></script>`
        : '<title>Tornato</title><p>ok</p>');
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      let host = null;
      for (const h of HOST_DI_ACCESSO) {
        await shell.evaluate((u) => window.filoShell.tabs.open(u), `http://${h}:${server.address().port}/login`);
        if (await expect.poll(() => viste.some((v) => v.host === h), { timeout: 3_000 }).toBe(true).then(() => true, () => false)) { host = h; break; }
      }
      expect(host, `nessun host di accesso si apre più in http: ${HOST_DI_ACCESSO.join(', ')}`).not.toBeNull();
      await expect.poll(() => viste.some((v) => v.url.startsWith('/ritorno')), { timeout: 10_000 }).toBe(true);
      const di = (inizio) => viste.find((v) => v.url.startsWith(inizio)).h;
      expect(di('/login')['sec-gpc']).toBeUndefined();
      expect(di('/programma')['sec-gpc'], 'lo script della pagina di accesso porta il GPC').toBeUndefined();
      expect(di('/logo')['sec-gpc'], 'l\'immagine della pagina di accesso porta il GPC').toBeUndefined();
      expect(di('/ritorno')['sec-gpc'], 'tornando al sito dalla pagina di accesso il GPC non parte').toBe('1');
    } finally { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); }
  });
});

// #1616.1: le maschere non si tradiscono, né nei riquadri vuoti né negli errori.
test('window.chrome nei riquadri vuoti e srcdoc che la pagina si crea è uguale a quello della pagina', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>RIQUADRI</title><p>ok</p>');
  const r = await page.evaluate(async () => {
    const descrivi = (w) => {
      const c = w.chrome || {};
      return {
        chiavi: Object.keys(c),
        runtime: Object.keys(c.runtime || {}),
        app: Object.keys(c.app || {}),
        funzioni: [c.csi, c.loadTimes, c.runtime && c.runtime.connect, c.app && c.app.getIsInstalled].map((f) => typeof f === 'function'
          && w.Function.prototype.toString.call(f) === `function ${f.name}() { [native code] }`
          && Object.getPrototypeOf(f) === w.Function.prototype && !Object.prototype.hasOwnProperty.call(f, 'prototype')),
        tempi: typeof (c.loadTimes && c.loadTimes().navigationType) === 'string' && typeof (c.csi && c.csi().pageT) === 'number',
      };
    };
    const vuoto = document.createElement('iframe');
    document.body.appendChild(vuoto);
    const doc = document.createElement('iframe');
    doc.srcdoc = '<p>dentro</p>';
    const caricato = new Promise((ok) => doc.addEventListener('load', ok, { once: true }));
    document.body.appendChild(doc);
    await caricato;
    return { pagina: descrivi(window), vuoto: descrivi(vuoto.contentWindow), srcdoc: descrivi(doc.contentWindow) };
  });
  expect(r.pagina.chiavi).toEqual(expect.arrayContaining(['app', 'runtime', 'csi', 'loadTimes']));
  expect(r.pagina.funzioni).toEqual([true, true, true, true]);
  expect(r.pagina.tempi).toBe(true);
  expect(r.vuoto, 'il riquadro vuoto creato dalla pagina').toEqual(r.pagina);
  expect(r.srcdoc, 'il riquadro srcdoc creato dalla pagina').toEqual(r.pagina);
});

// Una pagina che legge gli stack come gli anti-bot: Filo in mezzo non deve vedersi. Il riferimento è un errore nativo
// lanciato dalla pagina stessa, senza niente di Filo: stessa forma.
const PAGINA_STACK = `<title>STACK</title><p>ok</p><script>
function chiamaRif() { try { [].reduce(function () {}); } catch (e) { return e.stack; } }
function chiamaToString() { try { Function.prototype.toString.call(1); } catch (e) { return e.stack; } }
function chiamaFiglio() { var w = document.body.appendChild(document.createElement('iframe')).contentWindow; try { w.Function.prototype.toString.call(1); } catch (e) { return e.stack; } }
function chiamaConnect() { try { chrome.runtime.connect(); } catch (e) { return e.stack; } }
function chiamaAppend() { try { document.body.appendChild(null); } catch (e) { return e.stack; } }
function chiamaGemello() { try { document.createTreeWalker(null); } catch (e) { return e.stack; } }
function profondo(n) { return n ? profondo(n - 1) : chiamaToString(); }
function preparato(chiama) {
  Error.prepareStackTrace = function (e, s) { return s.map(function (x) { return String(x.getFunctionName()) + '@' + String(x.getScriptNameOrSourceURL() || ''); }); };
  try { return chiama(); } finally { Error.prepareStackTrace = undefined; }
}
function esiti() {
  return { rif: chiamaRif(), toString: chiamaToString(), figlio: chiamaFiglio(), connect: chiamaConnect(), append: chiamaAppend(), gemello: chiamaGemello(), profondo: profondo(30),
    preparato: preparato(chiamaToString), preparatoRif: preparato(chiamaRif) };
}
</script>`;

test('gli errori delle funzioni mascherate hanno lo stack di Chrome: il nativo e poi chi ha chiamato, niente di Filo', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA_STACK);
  const s = await page.evaluate(() => window.esiti());
  const righe = (t) => String(t).split('\n');
  const DI_FILO = /preload|mondo-chrome|riquadri-vuoti|sembraNativa|fingerprint-guard|filo:\/\//i;
  const NATIVO = /^ {4}at [\w.]*\w \(<anonymous>\)$/;
  const PAGINA = (nome) => new RegExp(`^ {4}at ${nome} \\(http://127\\.0\\.0\\.1:\\d+/\\d+:\\d+:\\d+\\)$`);
  const rif = righe(s.rif);
  expect(rif[1]).toMatch(NATIVO);
  expect(rif[2]).toMatch(PAGINA('chiamaRif'));

  const ts = righe(s.toString);
  expect(ts[0]).toBe('TypeError: Function.prototype.toString requires that \'this\' be a Function');
  expect(ts[1], s.toString).toMatch(NATIVO);
  expect(ts[2], s.toString).toMatch(PAGINA('chiamaToString'));
  expect(ts[3], s.toString).toMatch(PAGINA('esiti'));
  expect(ts.length, s.toString).toBe(rif.length);

  const fg = righe(s.figlio);
  expect(fg[1], s.figlio).toMatch(NATIVO);
  expect(fg[2], s.figlio).toMatch(PAGINA('chiamaFiglio'));
  expect(fg.length, s.figlio).toBe(rif.length);

  const cn = righe(s.connect);
  expect(cn[0]).toMatch(/^TypeError: Error in invocation of runtime\.connect\(.*must specify an Extension ID/);
  expect(cn[1], s.connect).toMatch(PAGINA('chiamaConnect'));
  expect(cn[2], s.connect).toMatch(PAGINA('esiti'));
  expect(cn.length, s.connect).toBe(rif.length - 1);

  const ap = righe(s.append);
  // La prima riga come quella di un nativo che nessuno avvolge, con lo stesso errore dei binding (#1883).
  expect(ap[0], s.append).toBe(righe(s.gemello)[0]);
  expect(ap[0]).toMatch(/^TypeError: .*parameter 1 is not of type 'Node'/);
  const qui = ap.findIndex((l) => PAGINA('chiamaAppend').test(l));
  expect(qui, s.append).toBeGreaterThan(0);
  expect(ap.slice(1, qui).every((l) => NATIVO.test(l)), s.append).toBe(true);

  // Con la chiamata in fondo a una ricorsione lo stack resta pieno fino al limite, tutto della pagina.
  const pr = righe(s.profondo);
  expect(pr.length, s.profondo).toBe(11);
  expect(pr[1]).toMatch(NATIVO);
  expect(pr[2]).toMatch(PAGINA('chiamaToString'));
  expect(pr.slice(3).every((l) => PAGINA('profondo').test(l)), s.profondo).toBe(true);

  // Chi prepara lo stack da sé riceve gli stessi passi.
  const fonte = (x) => x.slice(x.indexOf('@') + 1);
  expect(s.preparato[0]).toBe('toString@');
  expect(s.preparato[1]).toMatch(/^chiamaToString@http:\/\/127\.0\.0\.1/);
  expect(s.preparato.map(fonte), s.preparato.join('\n')).toEqual(s.preparatoRif.map(fonte));

  for (const t of [s.toString, s.figlio, s.connect, s.append, s.profondo, s.preparato.join('\n')]) expect(t).not.toMatch(DI_FILO);
});
