// Verifica di #1809.1, giro 1: il browser applica il meta dell'upgrade ovunque stia dentro la testata, non solo da figlio
// diretto. Lì il modulo parte cifrato, e «Dati in chiaro» è un falso allarme.

import { test, expect } from '../../fixtures/electron.mjs';
import { chiudiLaRete } from '../../helpers/reteChiusa.mjs';

async function servi(app, pagine) {
  await chiudiLaRete(app);
  await app.evaluate(async ({ session }, { pg }) => {
    globalThis.__sbInvii = [];
    const nostri = new Set(Object.keys(pg).map((k) => k.split('/')[0]));
    const risposta = (req) => {
      const u = new URL(req.url);
      if (req.method === 'POST') globalThis.__sbInvii.push(req.url);
      const html = pg[u.hostname + u.pathname];
      if (typeof html === 'string') return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (nostri.has(u.hostname)) return new Response('', { status: 404 });
      return globalThis.__reteChiusa.resto(req);
    };
    for (const s of ['http', 'https']) {
      try { session.defaultSession.protocol.unhandle(s); } catch (_) {}
      session.defaultSession.protocol.handle(s, risposta);
    }
    globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, ct: null, sandbox: null, rdap: async () => 4000, llm: async () => ({ suspicious: false, reason: null }) });
  }, { pg: pagine });
}

const titoloAvviso = (app, host) => app.evaluate(({ BrowserWindow }, h) => {
  for (const w of BrowserWindow.getAllWindows()) {
    for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
      let qui = '';
      try { qui = new URL(t.view.webContents.getURL()).hostname; } catch (_) {}
      if (qui === h) return (t.sbAvviso && t.sbAvviso.message && t.sbAvviso.message.title) || '';
    }
  }
  return 'nessuna scheda';
}, host);

const MODULO = (azione) => `<form action="${azione}" method="post">`
  + '<input name="utente" placeholder="Utente"><input type="password" name="pw" placeholder="Password"><button>Entra</button></form>';

test('r1 il meta dell\'upgrade dentro la testata ma non suo figlio diretto: il modulo arriva in https, e niente «Dati in chiaro»', async ({ app, openTab }) => {
  const pag = '<!doctype html><html><head><title>Accedi</title><script>'
    + 'const d=document.createElement("div");document.head.appendChild(d);'
    + 'const m=document.createElement("meta");m.httpEquiv="Content-Security-Policy";m.content="upgrade-insecure-requests";d.appendChild(m);'
    + `</script></head><body>${MODULO('http://banca-annidata.it/entra')}</body></html>`;
  await servi(app, { 'banca-annidata.it/accesso': pag });
  const page = await openTab('https://banca-annidata.it/accesso');
  await expect(page.locator('input[type=password]')).toBeVisible();
  await new Promise((ok) => setTimeout(ok, 3500));
  const titolo = await titoloAvviso(app, 'banca-annidata.it');
  // Chiuso l'avviso, se c'è, il modulo si invia: dove arriva lo dice il browser.
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs; const t = tm && tm.tabs.find((x) => x.sbAvviso);
      if (t) tm._sbScelta(t, 'continua');
    }
  });
  await page.fill('input[name=utente]', 'mario');
  await page.fill('input[type=password]', 'segreta');
  await page.click('button');
  await expect.poll(() => app.evaluate(() => globalThis.__sbInvii.find((u) => u.endsWith('/entra')) || ''), { timeout: 8000 })
    .toBe('https://banca-annidata.it/entra');
  expect(titolo).not.toBe('Dati in chiaro');
});
