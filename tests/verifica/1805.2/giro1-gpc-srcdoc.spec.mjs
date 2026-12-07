// Verifica #1805.2 giro 1: «non tracciarmi» letto dal primo script dei riquadri col contenuto scritto dalla pagina (srcdoc),
// quelli che la pagina non tocca durante il caricamento (il caso toccato per posizione è la domanda D-383, opzione 1).
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

test.use({ hostInPiu: ['sito-a.test'] });

// Ogni riquadro manda al padre quello che il suo primo script legge; il padre non tocca i riquadri.
const SCRIPT_FIGLIO = (chi) => `<script>parent.postMessage({ chi: '${chi}', gpc: navigator.globalPrivacyControl }, '*')<\/script>`;
const js = (s) => JSON.stringify(s).replace(/<\//g, '<\\/');
const attr = (s) =>s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const ATTESI = ['html', 'htmlSandbox', 'annidato', 'creatoPrima', 'creatoDopo', 'scrittoBlank'];

async function apriSito() {
  const srv = createServer((req, res) => {
    const caso = new URL(req.url, 'http://x').searchParams.get('caso') || '';
    const annidato = `<iframe srcdoc="${attr(SCRIPT_FIGLIO('annidato').replace("parent.postMessage", 'parent.parent.postMessage'))}"></iframe>`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><title>SRCDOC ${caso}</title>
<script>window.__r = {}; addEventListener('message', (e) => { if (e.data && e.data.chi) window.__r[e.data.chi] = e.data.gpc; });</script>
</head><body>
<iframe srcdoc="${attr(SCRIPT_FIGLIO('html'))}"></iframe>
<iframe sandbox="allow-scripts" srcdoc="${attr(SCRIPT_FIGLIO('htmlSandbox'))}"></iframe>
<iframe srcdoc="${attr(annidato)}"></iframe>
<script>
  const a = document.createElement('iframe');
  a.srcdoc = ${JSON.stringify(SCRIPT_FIGLIO('creatoPrima'))};
  document.body.appendChild(a);
  const b = document.createElement('iframe');
  document.body.appendChild(b);
  b.srcdoc = ${JSON.stringify(SCRIPT_FIGLIO('creatoDopo'))};
  setTimeout(() => {
    const c = document.createElement('iframe');
    document.body.appendChild(c);
    c.contentDocument.open();
    c.contentDocument.write(${JSON.stringify(SCRIPT_FIGLIO('scrittoBlank'))});
    c.contentDocument.close();
  }, 50);
</script>
<p id="ok">ok</p></body></html>`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  return {
    url: (caso) => `http://sito-a.test:${port}/pagina?caso=${caso}`,
    async close() { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); },
  };
}

async function trovaPagina(app, prova, tetto = 20000) {
  const fine = Date.now() + tetto;
  while (Date.now() < fine) {
    for (const p of app.windows().filter((w) => { try { return !w.isClosed() && prova(w.url()); } catch (_) { return false; } }).reverse()) {
      try { await p.waitForSelector('#ok', { timeout: 1500 }); return p; } catch (_) {}
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('pagina non trovata');
}

async function letture(page) {
  await expect.poll(() => page.evaluate(() => Object.keys(window.__r || {}).length), { timeout: 10000 }).toBe(ATTESI.length);
  return page.evaluate(() => window.__r);
}
const tutteVere = Object.fromEntries(ATTESI.map((k) => [k, true]));

test('Automatico, finestra normale: il primo script di ogni riquadro srcdoc legge «non tracciarmi» acceso', async ({ openTab }) => {
  const sito = await apriSito();
  try {
    const page = await openTab(sito.url('norm'));
    await page.waitForSelector('#ok');
    expect(await letture(page)).toEqual(tutteVere);
  } finally { await sito.close(); }
});

test('Privacy massima in incognito: il primo script di ogni riquadro srcdoc legge «non tracciarmi» acceso', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const sito = await apriSito();
  try {
    await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { cookies: { mode: 'privacy', trustedSites: [] } } } }));
    await shell.evaluate(() => window.filoShell.openIncognito());
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs)), { timeout: 15000 }).toBe(true);
    await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito)._filoTabs.openTab(u); }, sito.url('privinc'));
    const page = await trovaPagina(app, (u) => u.includes('caso=privinc'));
    // La pagina sta nello spazio del suo sito, non in quello della finestra: è il caso di #777.
    const part = await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
      const t = w._filoTabs.tabs.find((x) => /caso=privinc/.test(x.url || ''));
      return { tab: t && t.partition, finestra: w._filoTabs.partition };
    });
    expect(part.tab).toBeTruthy();
    expect(part.tab).not.toBe(part.finestra);
    expect(await letture(page)).toEqual(tutteVere);
  } finally { await sito.close(); }
});
