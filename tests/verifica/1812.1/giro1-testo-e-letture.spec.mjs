// Verifica #1812.1 giro 1: il testo dentro un contenitore «display: contents» arriva al blocco geografico; i riquadri
// aggiunti dopo il caricamento non rifanno la lettura; una ricarica e una pagina nuova nella stessa scheda sì.

import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const tabsDi = (BrowserWindow) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;

async function contaLetture(app) {
  await app.evaluate(() => {
    const T = globalThis.SN_TESTO_PAGINA;
    globalThis.__letture = [];
    const leggi = T.leggi;
    T.leggi = (wc, limite, o) => { globalThis.__letture.push({ url: wc.getURL(), t: Date.now() }); return leggi(wc, limite, o); };
  });
  return (url) => app.evaluate((_e, u) => globalThis.__letture.filter((l) => l.url === u).length, url);
}

test('una pagina col corpo in un contenitore «display: contents» e l\'avviso di blocco geografico: il blocco scatta', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => {
    globalThis.__geo = [];
    globalThis.SN_GEOBLOCK.onDetected((s) => globalThis.__geo.push(s));
  });
  const u = testServer.html(`<!doctype html><html><head><title>Video svelte</title></head><body>
    <div style="display: contents"><div style="display: contents"><p>This video is not available in your country</p></div></div></body></html>`, { pubblico: true });
  await openTab(u);
  await expect.poll(() => app.evaluate((_e, x) => globalThis.__geo.filter((s) => s.url === x).length, u), { timeout: 8_000 }).toBe(1);
});

test('riquadri che entrano e si ricaricano dopo il caricamento: una lettura sola prima del campione ritardato', async ({ app, openTab, testServer }) => {
  const letture = await contaLetture(app);
  const ad = testServer.html('<!doctype html><title>Pubblicità</title><p>Compra</p>', { pubblico: true });
  const u = testServer.html(`<!doctype html><title>Notizie</title><body><main><p>Il consiglio comunale ha approvato il bilancio.</p></main>
    <script>window.addEventListener('load', () => {
      const metti = () => { const f = document.createElement('iframe'); f.src = ${JSON.stringify(ad)}; document.body.appendChild(f); return f; };
      setTimeout(() => { const f = metti(); setTimeout(() => { f.src = ${JSON.stringify(ad)} + '?giro=2'; }, 500); }, 200);
      setTimeout(metti, 400);
      setTimeout(metti, 700);
    });</script></body>`, { pubblico: true });
  await openTab(u);
  await expect.poll(() => letture(u), { timeout: 8_000 }).toBeGreaterThan(0);
  await new Promise((r) => setTimeout(r, 1400));
  expect(await letture(u)).toBe(1);
});

test('la stessa pagina ricaricata con un testo nuovo, poi chiusa: in archivio c\'è il testo nuovo', async ({ app, shell }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  let n = 0;
  const server = createServer((req, res) => {
    n += 1;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(n === 1
      ? '<!doctype html><title>Menu del giorno</title><main><p>Oggi pasta e fagioli.</p></main>'
      : '<!doctype html><title>Menu del giorno</title><main><p>Oggi risotto ai funghi porcini.</p></main>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const u = `http://sito-pubblico.test:${server.address().port}/menu`;
  try {
    await app.evaluate(async ({ BrowserWindow }, x) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
      const tab = tm.openTab(x);
      const t = typeof tab === 'object' && tab ? tab : tm.tabs.find((y) => y.id === tab);
      const wc = t.view.webContents;
      await new Promise((ok) => wc.once('did-stop-loading', ok));
      await new Promise((ok) => setTimeout(ok, 500));
      wc.reload();
      await new Promise((ok) => wc.once('did-stop-loading', ok));
      await new Promise((ok) => setTimeout(ok, 500));
      tm.closeTab(t.id, { via: 'prova' });
    }, u);
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list())
      .filter((e) => e.title === 'Menu del giorno').map((e) => e.snippet || '').join('|')), { timeout: 10_000 }).toContain('risotto');
  } finally { try { server.closeAllConnections?.(); } catch (_) {} server.close(); }
});

test('«cancella le pagine …» con altri verbi del vedere, col riassunto spento: propone tutte quelle di ieri', async ({ app, openTab }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ riassuntoSchede: { enabled: false } }));
  const giorno = (delta, ore) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta, ore).toISOString(); };
  await app.evaluate(async (_e, lista) => { for (const s of lista) await globalThis.SN_ARCHIVED_TABS.archive(s); }, [
    { url: 'https://oggi-uno.test/', title: 'Oggi uno', closedAt: giorno(0, 0) },
    { url: 'https://ieri-uno.test/', title: 'Ieri uno', closedAt: giorno(-1, 9) },
    { url: 'https://ieri-due.test/', title: 'Ieri due', closedAt: giorno(-1, 23) },
  ]);
  const home = await openTab('filo://newtab/');
  for (const q of ['cancella le pagine visitate ieri', 'elimina le pagine che ho consultato ieri', 'cancella i siti che ho navigato ieri',
    'cancella quello che ho letto ieri sera e ieri mattina', 'cancella le schede che ho guardato ieri']) {
    const x = await home.evaluate((query) => chrome.runtime.sendMessage({ type: 'archivio_da_cancellare', query }), q);
    const attese = /sera e ieri mattina/.test(q) ? ['Ieri due', 'Ieri uno'] : ['Ieri due', 'Ieri uno'];
    expect((x.results || []).map((y) => y.title).sort(), q).toEqual(attese);
  }
});
