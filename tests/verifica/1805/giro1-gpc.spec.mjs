// Verifica #1805 giro 1 (#753): ogni sessione nasce con «non tracciarmi» e blocco tracker, dal primo script e in ogni riquadro.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { createServer as createNetServer, connect as netConnect } from 'node:net';

test.use({ hostInPiu: ['sito-a.test', 'sito-c.test', 'www.google-analytics.com'] });

async function apriSito() {
  const log = [];
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    log.push({ path: u.pathname, caso: u.searchParams.get('caso'), host: req.headers.host, gpc: req.headers['sec-gpc'] ?? null });
    const port = srv.address().port;
    if (u.pathname === '/collect') { res.writeHead(200, { 'Content-Type': 'image/gif' }); res.end(''); return; }
    const caso = u.searchParams.get('caso') || '';
    if (u.pathname === '/frame') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><head><script>parent.postMessage({ chi: ${JSON.stringify(u.searchParams.get('chi'))}, gpc: navigator.globalPrivacyControl }, '*');</script></head><body>f</body></html>`);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><title>GPC ${caso}</title>
<script>
  window.__gpcTesta = navigator.globalPrivacyControl;
  window.__riquadri = {};
  addEventListener('message', (e) => { if (e.data && e.data.chi) window.__riquadri[e.data.chi] = e.data.gpc; });
</script></head><body>
<iframe name="vuoto"></iframe>
<iframe srcdoc="<p>s</p>"></iframe>
<script>
  window.__vuotoNome = window.frames['vuoto'].navigator.globalPrivacyControl;
  window.__vuotoIndice = window.frames[0].navigator.globalPrivacyControl;
  window.__srcdoc = window.frames[1].navigator.globalPrivacyControl;
  const f = document.createElement('iframe'); document.body.appendChild(f);
  window.__creato = f.contentWindow.navigator.globalPrivacyControl;
</script>
<iframe src="/frame?chi=stesso&caso=${caso}"></iframe>
<iframe src="http://sito-c.test:${port}/frame?chi=altro&caso=${caso}"></iframe>
<img src="http://www.google-analytics.com:${port}/collect?caso=${caso}">
<p id="ok">ok</p></body></html>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  return {
    port, log,
    url: (caso) => `http://sito-a.test:${port}/pagina?caso=${caso}`,
    async close() { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); },
  };
}

async function startSocks5() {
  const live = new Set();
  const server = createNetServer((socket) => {
    live.add(socket); socket.on('close', () => live.delete(socket)); socket.on('error', () => {});
    socket.once('data', () => {
      socket.write(Buffer.from([0x05, 0x00]));
      socket.once('data', (req) => {
        const atyp = req[3];
        let port;
        if (atyp === 0x01) port = req.readUInt16BE(8);
        else if (atyp === 0x03) port = req.readUInt16BE(5 + req[4]);
        else { socket.end(); return; }
        const up = netConnect(port, '127.0.0.1', () => {
          socket.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
          socket.pipe(up); up.pipe(socket);
        });
        up.on('error', () => { try { socket.destroy(); } catch (_) {} });
        socket.on('close', () => { try { up.destroy(); } catch (_) {} });
      });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { port: server.address().port, async close() { for (const s of live) { try { s.destroy(); } catch (_) {} } await new Promise((r) => server.close(r)); } };
}

async function trovaPagina(app, prova, tetto = 20000) {
  const fine = Date.now() + tetto;
  while (Date.now() < fine) {
    const cand = app.windows().filter((w) => { try { return !w.isClosed() && prova(w.url()); } catch (_) { return false; } }).reverse();
    for (const p of cand) {
      try { await p.waitForSelector('#ok', { timeout: 1500 }); return p; } catch (_) {}
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('pagina non trovata');
}

async function setMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="cookie-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="cookie-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

async function apriIncognito(app, shell) {
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs)), { timeout: 15000 }).toBe(true);
}
const apriInIncognito = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(u);
}, url);

async function letture(page) {
  await expect.poll(() => page.evaluate(() => Object.keys(window.__riquadri || {}).length), { timeout: 10000 }).toBe(2);
  return page.evaluate(() => ({
    testa: window.__gpcTesta, stesso: window.__riquadri.stesso, altro: window.__riquadri.altro,
    vuotoNome: window.__vuotoNome, vuotoIndice: window.__vuotoIndice, srcdoc: window.__srcdoc, creato: window.__creato,
  }));
}
const tutteVere = { testa: true, stesso: true, altro: true, vuotoNome: true, vuotoIndice: true, srcdoc: true, creato: true };

function headerDel(sito, caso) {
  const righe = sito.log.filter((r) => r.caso === caso && r.path !== '/collect');
  return { n: righe.length, senza: righe.filter((r) => r.gpc !== '1').map((r) => `${r.host}${r.path}`) };
}
const trackerArrivato = (sito, caso) => sito.log.some((r) => r.caso === caso && r.path === '/collect');

test('scheda normale (Automatico): segnale in testa, nei riquadri, header ovunque, tracker bloccato', async ({ app, openTab }) => {
  const sito = await apriSito();
  try {
    const page = await openTab(sito.url('norm'));
    await page.waitForSelector('#ok');
    expect(await letture(page)).toEqual(tutteVere);
    const h = headerDel(sito, 'norm');
    expect(h.n).toBeGreaterThanOrEqual(3);
    expect(h.senza).toEqual([]);
    expect(trackerArrivato(sito, 'norm')).toBe(false);
  } finally { await sito.close(); }
});

test('incognito (Automatico): segnale, header e tracker bloccato', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const sito = await apriSito();
  try {
    await apriIncognito(app, shell);
    await apriInIncognito(app, sito.url('inc'));
    const page = await trovaPagina(app, (u) => u.includes('caso=inc'));
    expect(await letture(page)).toEqual(tutteVere);
    const h = headerDel(sito, 'inc');
    expect(h.n).toBeGreaterThanOrEqual(3);
    expect(h.senza).toEqual([]);
    await page.waitForTimeout(800);
    expect(trackerArrivato(sito, 'inc')).toBe(false);
  } finally { await sito.close(); }
});

test('Privacy massima, finestra normale e incognito: segnale, header e tracker bloccato', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const sito = await apriSito();
  try {
    await setMode(openTab, 'privacy');
    const page = await openTab(sito.url('priv'));
    await page.waitForSelector('#ok');
    expect(await letture(page)).toEqual(tutteVere);
    expect(headerDel(sito, 'priv').senza).toEqual([]);
    expect(trackerArrivato(sito, 'priv')).toBe(false);

    await apriIncognito(app, shell);
    await apriInIncognito(app, sito.url('privinc'));
    const inc = await trovaPagina(app, (u) => u.includes('caso=privinc'));
    expect(await letture(inc)).toEqual(tutteVere);
    const h = headerDel(sito, 'privinc');
    expect(h.n).toBeGreaterThanOrEqual(3);
    expect(h.senza).toEqual([]);
    await inc.waitForTimeout(800);
    expect(trackerArrivato(sito, 'privinc')).toBe(false);
  } finally { await sito.close(); }
});

test('scheda da un altro paese: segnale, header e tracker bloccato', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const sito = await apriSito();
  const socks = await startSocks5();
  try {
    await app.evaluate(async (_e, ep) => {
      await globalThis.SN_STORAGE.updateSettings({ proxy: { datacenter: ep, bypass: '<-loopback>' } });
    }, `socks5://127.0.0.1:${socks.port}`);
    const page = await openTab(sito.url('prima'));
    await page.waitForSelector('#ok');
    const tabId = await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs?.tabs || [])) if (/caso=prima/.test(t.url || '')) return t.id;
      return null;
    });
    const r = await app.evaluate(async ({ BrowserWindow }, id) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs?.tabs.some((t) => t.id === id));
      const res = await w._filoTabs.setTabProxy(id, 'US');
      w._filoTabs.navigate(id, w._filoTabs.tabs.find((t) => t.id === id).url.replace('caso=prima', 'caso=proxy'));
      return res;
    }, tabId);
    expect(r.ok).toBe(true);
    const p2 = await trovaPagina(app, (u) => u.includes('caso=proxy'));
    expect(await letture(p2)).toEqual(tutteVere);
    const h = headerDel(sito, 'proxy');
    expect(h.n).toBeGreaterThanOrEqual(3);
    expect(h.senza).toEqual([]);
    await p2.waitForTimeout(800);
    expect(trackerArrivato(sito, 'proxy')).toBe(false);
  } finally { await socks.close(); await sito.close(); }
});

test('Manuale con un incognito aperto spegne header e proprietà; Automatico li riaccende', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const sito = await apriSito();
  try {
    await apriIncognito(app, shell);
    await setMode(openTab, 'manual');
    await apriInIncognito(app, sito.url('man'));
    const man = await trovaPagina(app, (u) => u.includes('caso=man'));
    await expect.poll(() => man.evaluate(() => Object.keys(window.__riquadri || {}).length), { timeout: 10000 }).toBe(2);
    expect(await man.evaluate(() => [window.__gpcTesta, window.__riquadri.stesso, window.__riquadri.altro])).toEqual([undefined, undefined, undefined]);
    const righe = sito.log.filter((r) => r.caso === 'man' && r.path !== '/collect');
    expect(righe.length).toBeGreaterThanOrEqual(3);
    expect(righe.filter((r) => r.gpc === '1')).toEqual([]);
    await man.waitForTimeout(800);
    expect(trackerArrivato(sito, 'man')).toBe(true);

    await setMode(openTab, 'default');
    await apriInIncognito(app, sito.url('auto'));
    const auto = await trovaPagina(app, (u) => u.includes('caso=auto'));
    expect(await letture(auto)).toEqual(tutteVere);
    expect(headerDel(sito, 'auto').senza).toEqual([]);
    await auto.waitForTimeout(800);
    expect(trackerArrivato(sito, 'auto')).toBe(false);
  } finally { await sito.close(); }
});
