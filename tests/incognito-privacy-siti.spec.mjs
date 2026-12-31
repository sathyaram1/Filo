// #777 — con Privacy massima anche l'incognito tiene i cookie di ogni sito per sé: un riquadro di C presente su A e su
// B non riconosce chi passa dall'uno all'altro. In Automatico l'incognito resta com'era (una sola partizione).

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';

test.use({ hostInPiu: ['sito-a.test', 'sito-b.test'] });

let server;
let port;

// /a e /b: pagina col riquadro di C (localhost); /a mette anche un cookie suo. Il riquadro di C, con ?set, ne mette uno
// di terza parte e dice alla pagina quali vede. La pagina scrive tutto nel titolo.
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const head = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
    if (u.pathname === '/c') {
      res.writeHead(200, head);
      res.end(`<!doctype html><script>
        ${u.searchParams.has('set') ? "document.cookie = 'c=1; SameSite=None; Secure; Max-Age=3600';" : ''}
        parent.postMessage({ c: document.cookie || '-' }, '*');
      </script>`);
      return;
    }
    if (u.pathname === '/a' && u.searchParams.has('set')) head['Set-Cookie'] = 'a=1; Max-Age=3600; Path=/';
    res.writeHead(200, head);
    const set = u.searchParams.has('set') ? '?set=1' : '';
    res.end(`<!doctype html><html><head><script>
      var top1 = document.cookie || '-';
      addEventListener('message', function (e) { if (e.data && e.data.c) document.title = 'T=' + top1 + '|C=' + e.data.c; });
    </script></head><body><iframe src="http://localhost:${port}/c${set}"></iframe></body></html>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});

test.afterAll(async () => {
  try { server.closeAllConnections?.(); } catch (_) {}
  await new Promise((r) => server.close(r));
});

const A = (q = '') => `http://sito-a.test:${port}/a${q}`;
const B = () => `http://sito-b.test:${port}/b`;

async function modalita(app, shell, mode) {
  await shell.evaluate((m) => window.filoShell.message({ type: 'update_settings', settings: { security: { cookies: { mode: m } } } }), mode);
  await expect.poll(() => app.evaluate((_e, m) => globalThis.__filoCookies.currentMode(false) === m, mode), { timeout: 5_000 }).toBe(true);
}

async function apriIncognito(app, shell) {
  const prima = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoIncognito).map((w) => w.id));
  await shell.evaluate(() => window.filoShell.openIncognito());
  let id = null;
  await expect.poll(async () => {
    id = await app.evaluate(({ BrowserWindow }, p) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs && !p.includes(x.id));
      return w ? w.id : null;
    }, prima);
    return id;
  }, { timeout: 15_000 }).not.toBeNull();
  return id;
}

async function chiudi(app, id) {
  await app.evaluate(({ BrowserWindow }, i) => { const w = BrowserWindow.fromId(i); if (w) w.destroy(); }, id);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, i) => !BrowserWindow.fromId(i), id), { timeout: 10_000 }).toBe(true);
}

// Apre `url` nella finestra `id` (una scheda nuova) e torna il titolo che la pagina scrive.
async function visita(app, id, url) {
  const tabId = await app.evaluate(({ BrowserWindow }, { i, u }) => {
    const tm = BrowserWindow.fromId(i)._filoTabs;
    const t = tm.openTab(u);
    return t && t.id != null ? t.id : (tm.tabs[tm.tabs.length - 1] || {}).id;
  }, { i: id, u: url });
  let titolo = '';
  await expect.poll(async () => {
    titolo = await app.evaluate(({ BrowserWindow }, { i, t }) => {
      const tab = BrowserWindow.fromId(i)._filoTabs.tabs.find((x) => x.id === t);
      const wc = tab && tab.view && tab.view.webContents;
      return wc && !wc.isDestroyed() && !wc.isLoading() ? wc.getTitle() : '';
    }, { i: id, t: tabId });
    return titolo.startsWith('T=');
  }, { timeout: 15_000 }).toBe(true);
  return titolo;
}

const finestraNormale = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).id);

test('Privacy massima in incognito: il riquadro di C su B non ritrova il cookie messo su A; in Automatico sì', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await modalita(app, shell, 'privacy');
  const inc = await apriIncognito(app, shell);
  expect(await visita(app, inc, A('?set'))).toBe('T=a=1|C=c=1');
  expect(await visita(app, inc, B()), 'il riquadro di C ha riconosciuto chi arrivava da A').toBe('T=-|C=-');
  // Lo stesso sito, nella stessa finestra, ritrova i suoi cookie: l'isolamento è per sito, non per scheda.
  expect(await visita(app, inc, A())).toBe('T=a=1|C=c=1');
  await chiudi(app, inc);

  // Controprova: in Automatico l'incognito tiene tutti i siti insieme, e C riconosce chi passa da A a B.
  await modalita(app, shell, 'default');
  const inc2 = await apriIncognito(app, shell);
  expect(await visita(app, inc2, A('?set'))).toBe('T=a=1|C=c=1');
  expect(await visita(app, inc2, B())).toBe('T=-|C=c=1');
  await chiudi(app, inc2);
});

test('Privacy massima: l\'incognito non ritrova i cookie della finestra normale, né quelli di un incognito chiuso', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await modalita(app, shell, 'privacy');
  const normale = await finestraNormale(app);
  expect(await visita(app, normale, A('?set'))).toBe('T=a=1|C=c=1');
  expect(await visita(app, normale, A())).toBe('T=a=1|C=c=1');

  const inc = await apriIncognito(app, shell);
  expect(await visita(app, inc, A()), 'l\'incognito ha ritrovato i cookie della finestra normale').toBe('T=-|C=-');
  expect(await visita(app, inc, A('?set'))).toBe('T=a=1|C=c=1');
  const parti = await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.fromId(i)._filoTabs.tabs.map((t) => t.partition), inc);
  expect(parti.filter((p) => /-priv-sito-a\.test$/.test(p || '')).length).toBeGreaterThan(0);
  await chiudi(app, inc);

  const inc2 = await apriIncognito(app, shell);
  expect(await visita(app, inc2, A()), 'un incognito nuovo ha ritrovato i cookie di quello chiuso').toBe('T=-|C=-');
  expect(await visita(app, inc2, B())).toBe('T=-|C=-');
  await chiudi(app, inc2);
});
