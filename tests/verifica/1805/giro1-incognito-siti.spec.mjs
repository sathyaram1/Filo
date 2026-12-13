// Verifica #1805 giro 1 (#777): con Privacy massima l'incognito tiene i cookie di ogni sito per sé.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test.use({ hostInPiu: ['sito-a.test', 'www.sito-a.test', 'sito-b.test'] });

async function apriSiti() {
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const port = srv.address().port;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (u.pathname === '/c') {
      res.end(`<!doctype html><script>
        ${u.searchParams.has('set') ? "document.cookie = 'c=1; SameSite=None; Secure; Max-Age=3600';" : ''}
        parent.postMessage({ c: document.cookie || '-' }, '*');</script>`);
      return;
    }
    const set = u.searchParams.has('set') ? '&set=1' : '';
    res.end(`<!doctype html><html><head><title>${u.pathname}</title><script>
      window.__c = null; addEventListener('message', (e) => { if (e.data && 'c' in e.data) window.__c = e.data.c; });
    </script></head><body><iframe src="http://localhost:${port}/c?x=${Math.random()}${set}"></iframe><p id="ok">ok</p></body></html>`);
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => {
    const port = srv.address().port;
    r({
      a: (q = '') => `http://sito-a.test:${port}/a?${q}`,
      wwwa: (q = '') => `http://www.sito-a.test:${port}/a?${q}`,
      b: (q = '') => `http://sito-b.test:${port}/b?${q}`,
      async close() { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((x) => srv.close(x)); },
    });
  }));
}

async function setMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="cookie-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="cookie-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

async function nuovoIncognito(app, shell) {
  const prima = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoIncognito && w._filoTabs).map((w) => w.id));
  await shell.evaluate(() => window.filoShell.openIncognito());
  let id = null;
  await expect.poll(async () => {
    id = await app.evaluate(({ BrowserWindow }, p) => (BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs && !p.includes(w.id)) || {}).id || null, prima);
    return Boolean(id);
  }, { timeout: 15000 }).toBe(true);
  return id;
}

let n = 0;
async function visita(app, winId, url) {
  const tag = `v${++n}`;
  const full = `${url}&tag=${tag}`;
  await app.evaluate(({ BrowserWindow }, { id, u }) => BrowserWindow.fromId(id)._filoTabs.openTab(u), { id: winId, u: full });
  const fine = Date.now() + 20000;
  while (Date.now() < fine) {
    const p = app.windows().find((w) => { try { return w.url().includes(`tag=${tag}`); } catch (_) { return false; } });
    if (p) {
      try {
        await p.waitForFunction(() => window.__c !== null, null, { timeout: 8000 });
        return p.evaluate(() => window.__c);
      } catch (_) {}
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('visita: pagina non trovata ' + full);
}

test('Privacy massima in incognito: il riquadro di C su B non ritrova il cookie messo su A; A sì, anche dal sottodominio', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const s = await apriSiti();
  try {
    await setMode(openTab, 'privacy');
    const inc = await nuovoIncognito(app, shell);
    expect(await visita(app, inc, s.a('set'))).toBe('c=1');
    expect(await visita(app, inc, s.b())).toBe('-');
    expect(await visita(app, inc, s.a())).toBe('c=1');
    expect(await visita(app, inc, s.wwwa())).toBe('c=1');
    // Un secondo incognito aperto insieme non vede niente del primo.
    const inc2 = await nuovoIncognito(app, shell);
    expect(await visita(app, inc2, s.a())).toBe('-');
    // Le partizioni dell'incognito non sono mai salvate su disco né con i nomi delle finestre normali.
    const parts = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoIncognito && w._filoTabs)
      .flatMap((w) => w._filoTabs.tabs.map((t) => t.partition || '')));
    for (const p of parts.filter(Boolean)) {
      expect(p.startsWith('persist:')).toBe(false);
      expect(p.startsWith('filo-priv-')).toBe(false);
    }
  } finally { await s.close(); }
});

test('Privacy massima in incognito: un sito fidato resta effimero e non ritrova l\'accesso della finestra normale', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const s = await apriSiti();
  try {
    await setMode(openTab, 'privacy');
    await app.evaluate(async () => {
      const st = await globalThis.SN_STORAGE.getSettings();
      await globalThis.SN_STORAGE.updateSettings({ security: { cookies: { ...st.security.cookies, trustedSites: ['sito-a.test'] } } });
    });
    const norm = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).id);
    expect(await visita(app, norm, s.a('set'))).toBe('c=1');
    const inc = await nuovoIncognito(app, shell);
    expect(await visita(app, inc, s.a())).toBe('-');
    const parts = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoIncognito && w._filoTabs)
      .flatMap((w) => w._filoTabs.tabs.map((t) => t.partition || '')));
    expect(parts.some((p) => p.startsWith('persist:'))).toBe(false);
  } finally { await s.close(); }
});

test('incognito: passando da Privacy massima ad Automatico a finestra aperta, i siti tornano insieme', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const s = await apriSiti();
  try {
    const inc = await nuovoIncognito(app, shell);
    // Automatico: un jar per la finestra, C su B vede il cookie messo su A.
    expect(await visita(app, inc, s.a('set'))).toBe('c=1');
    expect(await visita(app, inc, s.b())).toBe('c=1');
    await setMode(openTab, 'privacy');
    expect(await visita(app, inc, s.b())).toBe('-');
  } finally { await s.close(); }
});
