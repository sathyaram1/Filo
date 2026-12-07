// #753 — ogni sessione di Filo nasce protetta: scheda normale, incognito, scheda da un altro paese e jar di Privacy
// massima ricevono lo stesso GPC (header e proprietà letta da uno script in <head>, anche nei riquadri) e lo stesso
// blocco dei tracker. Prima incognito e proxy nascevano senza niente, e la proprietà arrivava solo al dom-ready.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { createServer as createNetServer, connect as netConnect } from 'node:net';

// Pagina con script in <head> e due riquadri che rispondono dal loro <head>: uno dello stesso sito, uno di un altro.
async function apriServer() {
  const richieste = [];
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    richieste.push({ path: u.pathname, nome: u.searchParams.get('nome') || '', gpc: req.headers['sec-gpc'] ?? null });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    if (u.pathname === '/f') {
      const nome = JSON.stringify(u.searchParams.get('nome') || '');
      res.end(`<!doctype html><html><head><script>
        parent.postMessage({ gpcRiquadro: ${nome}, valore: String(navigator.globalPrivacyControl) }, '*');
      </script></head><body>riquadro</body></html>`);
      return;
    }
    const porta = srv.address().port;
    res.end(`<!doctype html><html><head><script>
      window.__gpc = { testa: String(navigator.globalPrivacyControl), riquadri: {} };
      addEventListener('message', (e) => { if (e.data && e.data.gpcRiquadro) window.__gpc.riquadri[e.data.gpcRiquadro] = e.data.valore; });
    </script><title>GPC_SESSIONI</title></head><body>
      <p id="ok">pagina</p>
      <iframe src="/f?nome=stesso"></iframe>
      <iframe src="http://localhost:${porta}/f?nome=altro"></iframe>
    </body></html>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    richieste,
    async close() {
      try { srv.closeAllConnections?.(); } catch (_) {}
      await new Promise((r) => srv.close(r));
    },
  };
}

// SOCKS5 minimo che rimanda ogni nome a 127.0.0.1: la scheda «da un altro paese» passa davvero da un proxy.
async function apriSocks() {
  let passaggi = 0;
  const vivi = new Set();
  const srv = createNetServer((sock) => {
    vivi.add(sock);
    sock.on('close', () => vivi.delete(sock));
    sock.on('error', () => {});
    sock.once('data', (saluto) => {
      if (saluto[0] !== 0x05) { sock.end(); return; }
      sock.write(Buffer.from([0x05, 0x00]));
      sock.once('data', (req) => {
        if (req[0] !== 0x05 || req[1] !== 0x01) { sock.end(); return; }
        let porta = null;
        if (req[3] === 0x01) porta = req.readUInt16BE(8);
        else if (req[3] === 0x03) porta = req.readUInt16BE(5 + req[4]);
        else { sock.end(); return; }
        passaggi++;
        const su = netConnect(porta, '127.0.0.1', () => {
          sock.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
          sock.pipe(su);
          su.pipe(sock);
        });
        su.on('error', () => { try { sock.destroy(); } catch (_) {} });
        sock.on('close', () => { try { su.destroy(); } catch (_) {} });
      });
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    porta: srv.address().port,
    passaggi: () => passaggi,
    async close() {
      for (const s of vivi) { try { s.destroy(); } catch (_) {} }
      await new Promise((r) => srv.close(r));
    },
  };
}

// Una vista ricreata (proxy, Privacy) lascia in app.windows() l'handle morto: si prova ogni candidato, dal più recente.
async function paginaCon(app, prova, tetto = 20_000) {
  const fine = Date.now() + tetto;
  while (Date.now() < fine) {
    const cand = app.windows().filter((w) => { try { return !w.isClosed() && prova(w.url()); } catch (_) { return false; } });
    for (const p of cand.reverse()) {
      try {
        await p.waitForFunction(() => window.__gpc && Object.keys(window.__gpc.riquadri).length === 2, null, { timeout: 2_000 });
        return p;
      } catch (_) {}
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('pagina con i due riquadri non trovata');
}

const letturaGpc = (page) => page.evaluate(() => window.__gpc);

function headerDopo(srv, da, path = '/p') {
  const r = srv.richieste.slice(da);
  const di = (p, nome) => {
    const x = r.find((q) => q.path === p && q.nome === nome);
    return x ? x.gpc : 'mai arrivata';
  };
  return { pagina: di(path, ''), stesso: di('/f', 'stesso'), altro: di('/f', 'altro') };
}

// Chromium chiude la richiesta al tracker con ERR_BLOCKED_BY_CLIENT prima di qualsiasi I/O di rete.
async function trackerBloccato(app, page, chi) {
  await app.evaluate(({ BrowserWindow, session }, c) => {
    let ses = null;
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w._filoTabs) continue;
      if (c.incognito && !w._filoIncognito) continue;
      for (const t of w._filoTabs.tabs) {
        if (c.proxy ? t.proxy : /^https?:/.test(t.url || '')) ses = t.view.webContents.session;
      }
    }
    globalThis.__filoErrTracker = null;
    (ses || session.defaultSession).webRequest.onErrorOccurred(
      { urls: ['*://*.google-analytics.com/*'] },
      (d) => { if (globalThis.__filoErrTracker === null) globalThis.__filoErrTracker = d.error; },
    );
  }, chi);
  await page.evaluate(() => {
    const img = new Image();
    img.src = 'https://www.google-analytics.com/collect?v=1&_t=' + Date.now();
    document.body.appendChild(img);
  });
  await expect.poll(() => app.evaluate(() => globalThis.__filoErrTracker), { timeout: 6_000 }).toBe('net::ERR_BLOCKED_BY_CLIENT');
}

async function modalita(app, shell, mode) {
  await shell.evaluate((m) => window.filoShell.message({ type: 'update_settings', settings: { security: { cookies: { mode: m } } } }), mode);
  await expect.poll(() => app.evaluate((_e, m) => globalThis.__filoCookies.currentMode(false) === m, mode), { timeout: 5_000 }).toBe(true);
}

async function apriIncognito(app, shell) {
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs)), { timeout: 15_000 }).toBe(true);
}

const apriInIncognito = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(u);
}, url);

function attesoProtetto(gpc, header) {
  expect(gpc.testa, 'script in <head> della pagina').toBe('true');
  expect(gpc.riquadri.stesso, 'riquadro della stessa origine').toBe('true');
  expect(gpc.riquadri.altro, 'riquadro di un altro sito').toBe('true');
  expect(header).toEqual({ pagina: '1', stesso: '1', altro: '1' });
}

test('scheda normale: GPC già in <head> e nei riquadri, header su pagina e riquadri', async ({ app, openTab }) => {
  const srv = await apriServer();
  try {
    await openTab(srv.base + '/p');
    const page = await paginaCon(app, (u) => u.startsWith(srv.base + '/p'));
    attesoProtetto(await letturaGpc(page), headerDopo(srv, 0));
  } finally { await srv.close(); }
});

test('incognito: nasce protetta come la finestra normale, tracker compresi', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const srv = await apriServer();
  try {
    await apriIncognito(app, shell);
    await apriInIncognito(app, srv.base + '/p');
    const page = await paginaCon(app, (u) => u.startsWith(srv.base + '/p'));
    const info = await app.evaluate(({ BrowserWindow, session }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
      const t = w._filoTabs.tabs.find((x) => /^https?:/.test(x.url || ''));
      const ses = t.view.webContents.session;
      return { separata: ses !== session.defaultSession, incognito: globalThis.__filoSessioni.eDiIncognito(ses) };
    });
    expect(info).toEqual({ separata: true, incognito: true });
    attesoProtetto(await letturaGpc(page), headerDopo(srv, 0));
    await trackerBloccato(app, page, { incognito: true });
  } finally { await srv.close(); }
});

test('scheda da un altro paese: la sessione proxata nasce protetta, tracker compresi', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const srv = await apriServer();
  const socks = await apriSocks();
  try {
    await openTab(srv.base + '/p');
    await paginaCon(app, (u) => u.startsWith(srv.base + '/p'));
    await app.evaluate(async (_e, endpoint) => {
      await globalThis.SN_STORAGE.updateSettings({ proxy: { datacenter: endpoint, bypass: '<-loopback>' } });
    }, `socks5://127.0.0.1:${socks.porta}`);
    const da = srv.richieste.length;
    const res = await app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      const t = w._filoTabs.tabs.find((x) => /^https?:/.test(x.url || ''));
      return w._filoTabs.setTabProxy(t.id, 'US');
    });
    expect(res && res.ok).toBe(true);
    await expect.poll(() => srv.richieste.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(da + 3);
    const page = await paginaCon(app, (u) => u.startsWith(srv.base + '/p'));
    const info = await app.evaluate(({ BrowserWindow, session }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      const t = w._filoTabs.tabs.find((x) => x.proxy);
      const ses = t.view.webContents.session;
      return { partizione: t.partition, separata: ses !== session.defaultSession, nata: globalThis.__filoSessioni.eNata(ses) };
    });
    expect(info.partizione).toMatch(/^proxy:/);
    expect(info.separata).toBe(true);
    expect(info.nata).toBe(true);
    expect(socks.passaggi()).toBeGreaterThan(0);
    attesoProtetto(await letturaGpc(page), headerDopo(srv, da));
    await trackerBloccato(app, page, { proxy: true });
  } finally {
    await socks.close();
    await srv.close();
  }
});

test('Privacy massima: il jar del sito nasce protetto, anche in incognito', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await modalita(app, shell, 'privacy');
  const srv = await apriServer();
  try {
    await openTab(srv.base + '/p?finestra=normale');
    const page = await paginaCon(app, (u) => u.startsWith(srv.base + '/p?finestra=normale'));
    const partizione = await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      return w._filoTabs.tabs.find((x) => /^https?:/.test(x.url || ''))?.partition || null;
    });
    expect(partizione).toMatch(/^filo-priv-/);
    attesoProtetto(await letturaGpc(page), headerDopo(srv, 0));
    await trackerBloccato(app, page, {});

    await apriIncognito(app, shell);
    const da = srv.richieste.length;
    await apriInIncognito(app, srv.base + '/p?finestra=incognito');
    const inc = await paginaCon(app, (u) => u.startsWith(srv.base + '/p?finestra=incognito'));
    expect(await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
      return w._filoTabs.tabs.find((x) => /^https?:/.test(x.url || ''))?.partition || null;
    })).toMatch(/^filo-incognito-.*-priv-/);
    attesoProtetto(await letturaGpc(inc), headerDopo(srv, da));
    await trackerBloccato(app, inc, { incognito: true });
  } finally { await srv.close(); }
});

// La modalità si sceglie con l'incognito già aperto: anche la sua sessione, nata prima, la segue. In Manuale niente
// GPC, nemmeno nei riquadri; tornando ad Automatico torna.
test('Manuale spegne GPC anche nell\'incognito già aperto, Automatico lo riaccende', async ({ app, openTab, shell }) => {
  test.setTimeout(120_000);
  await apriIncognito(app, shell);
  await modalita(app, shell, 'manual');
  const srv = await apriServer();
  try {
    await openTab(srv.base + '/p?finestra=normale');
    const normale = await paginaCon(app, (u) => u.startsWith(srv.base + '/p?finestra=normale'));
    await apriInIncognito(app, srv.base + '/p?finestra=incognito');
    const incognito = await paginaCon(app, (u) => u.startsWith(srv.base + '/p?finestra=incognito'));
    const spento = { testa: 'undefined', riquadri: { stesso: 'undefined', altro: 'undefined' } };
    expect(await letturaGpc(normale)).toEqual(spento);
    expect(await letturaGpc(incognito)).toEqual(spento);
    expect(srv.richieste.filter((r) => r.gpc !== null)).toEqual([]);
    expect(srv.richieste.length).toBeGreaterThanOrEqual(6);

    await modalita(app, shell, 'default');
    const da = srv.richieste.length;
    await apriInIncognito(app, srv.base + '/p?finestra=incognito2');
    const riacceso = await paginaCon(app, (u) => u.startsWith(srv.base + '/p?finestra=incognito2'));
    attesoProtetto(await letturaGpc(riacceso), headerDopo(srv, da));
  } finally { await srv.close(); }
});

// La finestra nascosta che apre i link sospetti per vedere dove portano manda GPC e blocca i tracker della pagina, ma
// segue i redirect fino in fondo, anche quando passano da un host-tracker (qui ad.doubleclick.net, mappato in locale).
test.describe('finestra nascosta dei link sospetti', () => {
  test.use({ hostInPiu: ['ad.doubleclick.net'] });
  test('nasce protetta e segue i redirect anche attraverso un tracker', async ({ app }) => {
  test.setTimeout(90_000);
  const caricamenti = [];
  const srv = createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    caricamenti.push(`${p}:${req.headers['sec-gpc'] ?? 'assente'}`);
    const porta = srv.address().port;
    if (p === '/r') { res.writeHead(302, { Location: `http://ad.doubleclick.net:${porta}/clk` }); res.end(); return; }
    if (p === '/clk') { res.writeHead(302, { Location: `http://127.0.0.1:${porta}/d` }); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><title>D</title><script src="https://www.google-analytics.com/analytics.js"></script></head><body>d</body></html>');
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    await app.evaluate(({ app: a }) => {
      globalThis.__filoGa = [];
      a.on('session-created', (ses) => {
        ses.webRequest.onErrorOccurred({ urls: ['*://*.google-analytics.com/*'] }, (d) => globalThis.__filoGa.push(d.error));
        ses.webRequest.onCompleted({ urls: ['*://*.google-analytics.com/*'] }, (d) => globalThis.__filoGa.push(`caricato ${d.statusCode}`));
      });
    });
    await app.evaluate(async (_e, u) => { await globalThis.SN_SAFEBROWSE.sandbox.detonate(u); }, `http://127.0.0.1:${srv.address().port}/r`);
    await expect.poll(() => caricamenti.some((c) => c.startsWith('/d:')), { timeout: 20_000 }).toBe(true);
    expect(caricamenti.slice(0, 3)).toEqual(['/r:1', '/clk:1', '/d:1']);
    await expect.poll(() => app.evaluate(() => globalThis.__filoGa.length), { timeout: 15_000 }).toBeGreaterThan(0);
    const ga = await app.evaluate(() => globalThis.__filoGa);
    expect(ga.filter((e) => e !== 'net::ERR_BLOCKED_BY_CLIENT'), JSON.stringify(ga)).toEqual([]);
  } finally {
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  }
  });
});

// I riquadri vuoti non ricevono il preload: il segnale ci arriva da ogni strada con cui la pagina li raggiunge, per
// indice e per nome compresi, anche appena creati da uno script.
test('riquadri vuoti scritti o creati dalla pagina leggono GPC come la pagina', async ({ openTab, testServer }) => {
  const url = testServer.html(`<!doctype html><html><head><script>
    window.__r = { pagina: String(navigator.globalPrivacyControl) };
    var f = document.createElement('iframe'); document.head.appendChild(f);
    __r.daScript = String(f.contentWindow.navigator.globalPrivacyControl);
    var g = f.contentDocument.createElement('iframe'); f.contentDocument.body.appendChild(g);
    __r.annidato = String(g.contentWindow.navigator.globalPrivacyControl);
    var h = document.createElement('iframe'); document.head.appendChild(h);
    __r.subitoPerIndice = String(frames[frames.length - 1].navigator.globalPrivacyControl);
  </script></head><body>
  <iframe name="vuoto"></iframe>
  <div id="contenitore"></div>
  <script>
    __r.perIndice = String(frames[2].navigator.globalPrivacyControl);
    __r.perNome = String(window.vuoto.navigator.globalPrivacyControl);
    document.getElementById('contenitore').innerHTML = '<p><iframe name="annidato"></iframe></p>';
  </script>
  <script>
    __r.inseritoDaScript = String(window.annidato.navigator.globalPrivacyControl);
    __r.descrittore = Object.getOwnPropertyDescriptor(Navigator.prototype, 'globalPrivacyControl').get.toString();
    __r.fatto = true;
  </script></body></html>`);
  const page = await openTab(url);
  await page.waitForFunction(() => window.__r && window.__r.fatto, null, { timeout: 10_000 });
  expect(await page.evaluate(() => window.__r)).toEqual({
    pagina: 'true', daScript: 'true', annidato: 'true', subitoPerIndice: 'true',
    perIndice: 'true', perNome: 'true', inseritoDaScript: 'true',
    descrittore: 'function get globalPrivacyControl() { [native code] }', fatto: true,
  });
});

// Un riquadro col contenuto scritto nella pagina (srcdoc) ha il preload suo: il suo primo script legge il segnale, che
// il riquadro sia nell'HTML o creato da uno script, toccato dalla pagina prima del load o no (#1805.2).
test('i riquadri srcdoc leggono GPC dal loro primo script, anche in incognito e in Privacy massima', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const dentro = (nome) => `<script>parent.postMessage({ srcdoc: '${nome}', gpc: String(navigator.globalPrivacyControl) }, '*')</script>`;
  const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const js = (s) => JSON.stringify(s).replace(/<\//g, '<\\/');
  const pagina = () => testServer.html(`<!doctype html><html><head><script>
    window.__s = {};
    addEventListener('message', (e) => { if (e.data && e.data.srcdoc) window.__s[e.data.srcdoc] = e.data.gpc; });
  </script></head><body>
  <iframe srcdoc="${attr(dentro('html'))}"></iframe>
  <iframe id="toccato" srcdoc="${attr(dentro('toccato'))}"></iframe>
  <iframe srcdoc="${attr(dentro('perIndice'))}"></iframe>
  <script>
    window.__s.toccatoDaFuori = String(document.getElementById('toccato').contentWindow.navigator.globalPrivacyControl);
    window.__s.perIndiceDaFuori = String(frames[2].navigator.globalPrivacyControl);
    var f = document.createElement('iframe'); f.srcdoc = ${js(dentro('script'))}; document.body.appendChild(f);
    var g = document.createElement('iframe'); g.srcdoc = ${js(dentro('scriptToccato'))}; document.body.appendChild(g);
    String(g.contentWindow.navigator.globalPrivacyControl);
    var h = document.createElement('iframe'); h.srcdoc = ${js(dentro('scriptPerIndice'))}; document.body.appendChild(h);
    String(frames[frames.length - 1].navigator.globalPrivacyControl);
  </script></body></html>`);
  const tutti = {
    html: 'true', toccato: 'true', toccatoDaFuori: 'true', perIndice: 'true', perIndiceDaFuori: 'true',
    script: 'true', scriptToccato: 'true', scriptPerIndice: 'true',
  };
  const letti = async (url) => {
    let v = null;
    await expect.poll(async () => {
      for (const p of app.windows().filter((w) => { try { return !w.isClosed() && w.url() === url; } catch (_) { return false; } })) {
        try { v = await p.evaluate(() => window.__s); if (v && Object.keys(v).length === Object.keys(tutti).length) return true; } catch (_) {}
      }
      return false;
    }, { timeout: 15_000 }).toBe(true);
    return v;
  };

  const normale = pagina();
  await openTab(normale);
  expect(await letti(normale), 'finestra normale').toEqual(tutti);
  await apriIncognito(app, shell);
  const inc = pagina();
  await apriInIncognito(app, inc);
  expect(await letti(inc), 'incognito').toEqual(tutti);
  await modalita(app, shell, 'privacy');
  const priv = pagina();
  await apriInIncognito(app, priv);
  expect(await letti(priv), 'incognito con Privacy massima').toEqual(tutti);
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoIncognito)._filoTabs.tabs
    .map((t) => t.partition || '')), 'la pagina in Privacy sta nel jar del suo sito').toContainEqual(expect.stringMatching(/-priv-/));
});

// Il preambolo arriva prima del primo script a ogni caricamento, non quasi sempre (#753: uno su trenta leggeva spento).
test('lo script in testa alla pagina legge GPC a ogni caricamento', async ({ openTab, testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html(`<!doctype html><html><head><script>
    document.title = 'G=' + String(navigator.globalPrivacyControl);
  </script></head><body>x</body></html>`);
  const page = await openTab(url);
  const letti = [];
  for (let i = 0; i < 40; i++) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    letti.push(await page.title());
  }
  expect(letti.filter((t) => t !== 'G=true'), letti.join(' ')).toEqual([]);
});
