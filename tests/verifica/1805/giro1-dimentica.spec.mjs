// Verifica #1805 giro 1 (#756.1): «Dimentica questo sito adesso» butta cookie e dati del sito, in ogni scheda e finestra.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { tastoDestro, aspettaMenu, scegli } from '../../helpers/menuLinguetta.mjs';

async function apriSito() {
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const head = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
    if (u.searchParams.has('set')) head['Set-Cookie'] = 'sess=abc; Max-Age=86400; Path=/';
    res.writeHead(200, head);
    const set = u.searchParams.has('set') ? "localStorage.setItem('k', 'v');" : '';
    res.end(`<!doctype html><meta charset="utf-8"><title>C=${(req.headers.cookie || '-').replace(/[<&]/g, '')}</title>
      <script>${set} window.__ls = localStorage.getItem('k') || '-';</script><p id="ok">pagina`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  return { url: (p) => `http://127.0.0.1:${port}${p}`, async close() { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); } };
}

async function privacy(app, shell) {
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { cookies: { mode: 'privacy', trustedSites: [] } } } }));
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .some((w) => w._filoTabs && !w._filoIncognito && w._filoTabs.cookieMode === 'privacy')), { timeout: 5000 }).toBe(true);
}

const apriIn = (app, winId, u) => app.evaluate(({ BrowserWindow }, a) => BrowserWindow.fromId(a.id)._filoTabs.openTab(a.u), { id: winId, u });

async function statoOra(app, id) {
  const s = await app.evaluate(async ({ BrowserWindow }, i) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const tab = w._filoTabs && w._filoTabs.tabs.find((x) => x.id === i);
      const wc = tab && tab.view && tab.view.webContents;
      if (wc && !wc.isDestroyed() && !wc.isLoading()) {
        let ls = null;
        // La vista che sta per essere rifatta può non rispondere più: senza tetto la lettura resta appesa (giro 3).
        try { ls = await Promise.race([wc.executeJavaScript('window.__ls || null'), new Promise((r) => setTimeout(() => r(null), 2000))]); } catch (_) {}
        if (wc.isDestroyed()) return null;
        return { t: wc.getTitle(), ls, url: wc.getURL(), part: tab.partition || null };
      }
    }
    return null;
  }, id);
  return s && s.t.startsWith('C=') && s.ls ? `${s.t}|LS=${s.ls}` : `(non pronta ${JSON.stringify(s)})`;
}
async function stato(app, id) {
  let v = '';
  await expect.poll(async () => { v = await statoOra(app, id); return v.startsWith('C='); }, { timeout: 15_000 }).toBe(true);
  return v;
}

async function vaiA(app, id, url) {
  await app.evaluate(({ BrowserWindow }, a) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (w._filoTabs && w._filoTabs.tabs.some((x) => x.id === a.id)) w._filoTabs.navigate(a.id, a.url);
    }
  }, { id, url });
  await expect.poll(() => app.evaluate(({ BrowserWindow }, a) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const t = w._filoTabs && w._filoTabs.tabs.find((x) => x.id === a.id);
      if (t && t.view) return t.view.webContents.getURL() === a.url && !t.view.webContents.isLoading();
    }
    return false;
  }, { id, url }), { timeout: 15_000 }).toBe(true);
}

const ricarica = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  for (const w of BrowserWindow.getAllWindows()) {
    const tab = w._filoTabs && w._filoTabs.tabs.find((x) => x.id === i);
    if (tab && tab.view) tab.view.webContents.reload();
  }
}, id);

// Dopo «Dimentica»: le due schede ripartite, e poi ricaricate a mano, non hanno né il cookie né i dati del sito.
async function dopoDimentica(app, a, b) {
  let subito = [];
  const fine = Date.now() + 15_000;
  while (Date.now() < fine) {
    subito = [await statoOra(app, b), await statoOra(app, a)];
    if (subito.every((x) => x.startsWith('C=-|'))) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  await ricarica(app, a); await ricarica(app, b);
  await new Promise((r) => setTimeout(r, 1500));
  const dopo = [await statoOra(app, b), await statoOra(app, a)];
  return { subito, dopo };
}

async function nuovoIncognito(app, shell) {
  await shell.evaluate(() => window.filoShell.openIncognito());
  let id = null;
  await expect.poll(async () => {
    id = await app.evaluate(({ BrowserWindow }) => (BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs) || {}).id || null);
    return Boolean(id);
  }, { timeout: 15000 }).toBe(true);
  return id;
}

test('Privacy massima: dimenticato da una scheda, il sito riparte senza cookie né dati anche nell\'altra scheda', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const s = await apriSito();
  try {
    await privacy(app, shell);
    const w1 = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).id);
    const a = await apriIn(app, w1, s.url('/p?set'));
    await stato(app, a);
    await vaiA(app, a, s.url('/p?altra=1'));
    expect(await stato(app, a)).toBe('C=sess=abc|LS=v');
    const b = await apriIn(app, w1, s.url('/p'));
    expect(await stato(app, b)).toBe('C=sess=abc|LS=v');
    await tastoDestro(shell, `.tab[data-id="${b}"]`);
    await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Dimentica questo sito adesso'));
    await scegli(app, 'Dimentica questo sito adesso');
    expect(await dopoDimentica(app, a, b)).toEqual({ subito: ['C=-|LS=-', 'C=-|LS=-'], dopo: ['C=-|LS=-', 'C=-|LS=-'] });
  } finally { await s.close(); }
});

test('Privacy massima in incognito: la voce c\'è e il sito riparte senza cookie né dati', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const s = await apriSito();
  try {
    await privacy(app, shell);
    const inc = await nuovoIncognito(app, shell);
    const a = await apriIn(app, inc, s.url('/p?set'));
    await stato(app, a);
    await vaiA(app, a, s.url('/p?altra=1'));
    expect(await stato(app, a)).toBe('C=sess=abc|LS=v');
    const b = await apriIn(app, inc, s.url('/p'));
    expect(await stato(app, b)).toBe('C=sess=abc|LS=v');
    // Anche la barra laterale dell'incognito porta incognito=1: la linguetta sta nella shell.
    const shellInc = app.windows().find((w) => { try { return w.url().includes('shell.html?incognito=1'); } catch (_) { return false; } });
    await shellInc.waitForSelector(`.tab[data-id="${b}"]`, { timeout: 10_000 });
    await tastoDestro(shellInc, `.tab[data-id="${b}"]`);
    await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Dimentica questo sito adesso'));
    await scegli(app, 'Dimentica questo sito adesso');
    expect(await dopoDimentica(app, a, b)).toEqual({ subito: ['C=-|LS=-', 'C=-|LS=-'], dopo: ['C=-|LS=-', 'C=-|LS=-'] });
  } finally { await s.close(); }
});
