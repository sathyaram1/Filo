// Esplorazione della verifica di #1809.1, giro 1.

import { test, expect } from '../../fixtures/electron.mjs';
import { chiudiLaRete } from '../../helpers/reteChiusa.mjs';

async function servi(app, pagine) {
  await chiudiLaRete(app);
  await app.evaluate(async ({ session }, { pg }) => {
    globalThis.__sbInvii = [];
    globalThis.__sbRichieste = [];
    const nostri = new Set(Object.keys(pg).map((k) => k.split('/')[0]));
    const risposta = (req) => {
      const u = new URL(req.url);
      globalThis.__sbRichieste.push(req.method + ' ' + req.url);
      if (req.method === 'POST') globalThis.__sbInvii.push(req.url);
      const html = pg[u.hostname + u.pathname];
      if (typeof html === 'string') return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
      if (html) return new Response(html.corpo, { headers: { 'content-type': 'text/html; charset=utf-8', ...html.intestazioni } });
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

async function avvisoDi(app, host) {
  return app.evaluate(({ BrowserWindow }, h) => {
    for (const w of BrowserWindow.getAllWindows()) {
      for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
        let qui = '';
        try { qui = new URL(t.view.webContents.getURL()).hostname; } catch (_) {}
        if (qui !== h) continue;
        const m = t.sbAvviso && t.sbAvviso.message;
        return { level: t.sbLevel || 'safe', title: m ? m.title : '' };
      }
    }
    return { level: 'nessuna scheda', title: '' };
  }, host);
}

async function inviaEGuarda(app, page, verso) {
  await page.fill('input[name=utente]', 'mario');
  await page.fill('input[type=password]', 'segreta');
  await page.click('button');
  await expect.poll(() => app.evaluate((_e, v) => globalThis.__sbInvii.filter((u) => u.endsWith(v)), verso), { timeout: 8000 }).not.toEqual([]);
  return app.evaluate((_e, v) => globalThis.__sbInvii.find((u) => u.endsWith(v)), verso);
}

const MODULO = (azione) => `<form action="${azione}" method="post">`
  + '<input name="utente" placeholder="Utente"><input type="password" name="pw" placeholder="Password"><button>Entra</button></form>';

test('meta dell\'upgrade dentro la testata ma non figlio diretto (scritto da uno script)', async ({ app, openTab }) => {
  const pag = '<!doctype html><html><head><title>Accedi</title><script>'
    + 'const d=document.createElement("div");document.head.appendChild(d);'
    + 'const m=document.createElement("meta");m.httpEquiv="Content-Security-Policy";m.content="upgrade-insecure-requests";d.appendChild(m);'
    + `</script></head><body>${MODULO('http://banca-annidata.it/entra')}</body></html>`;
  await servi(app, { 'banca-annidata.it/accesso': pag });
  const page = await openTab('https://banca-annidata.it/accesso');
  await expect(page.locator('input[type=password]')).toBeVisible();
  await new Promise((ok) => setTimeout(ok, 3500));
  const a = await avvisoDi(app, 'banca-annidata.it');
  console.log('[esplora annidata] avviso', JSON.stringify(a));
  if (a.level !== 'safe') {
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) {
        const tm = w._filoTabs; const t = tm && tm.tabs.find((x) => x.sbAvviso);
        if (t) tm._sbScelta(t, 'continua');
      }
    });
  }
  console.log('[esplora annidata] invio', await inviaEGuarda(app, page, '/entra'));
});

test('app di una pagina sola: dopo l\'accesso senza ricaricare, un altro sito e poi Indietro', async ({ app, openTab }) => {
  const shell1 = `<title>App</title><div id="vista">Home</div><script>
    addEventListener('pageshow', (e) => { window.__persistito = e.persisted; });
    const mostra = () => { document.getElementById('vista').innerHTML = ${JSON.stringify(MODULO('http://app-indietro.it/entra'))}; };
    if (location.pathname === '/accesso') mostra();
    else setTimeout(() => { history.pushState({}, '', '/accesso'); mostra(); }, 300);
  </script>`;
  const csp = { 'content-security-policy': 'upgrade-insecure-requests' };
  await servi(app, {
    'app-indietro.it/': { corpo: shell1, intestazioni: csp },
    'app-indietro.it/accesso': { corpo: shell1, intestazioni: csp },
    'altro-sito-indietro.it/': '<title>Altro</title><p>Altro</p>',
  });
  const page = await openTab('https://app-indietro.it/');
  await expect(page.locator('input[type=password]')).toBeVisible();
  await new Promise((ok) => setTimeout(ok, 2500));
  console.log('[esplora indietro] prima', JSON.stringify(await avvisoDi(app, 'app-indietro.it')));
  await page.evaluate(() => { location.href = 'https://altro-sito-indietro.it/'; });
  await page.waitForURL('https://altro-sito-indietro.it/');
  await page.evaluate(() => history.back());
  await page.waitForURL('https://app-indietro.it/accesso');
  await expect(page.locator('input[type=password]')).toBeVisible();
  await new Promise((ok) => setTimeout(ok, 3500));
  console.log('[esplora indietro] persistito', await page.evaluate(() => window.__persistito));
  console.log('[esplora indietro] richieste', JSON.stringify(await app.evaluate(() => globalThis.__sbRichieste)));
  const a = await avvisoDi(app, 'app-indietro.it');
  console.log('[esplora indietro] dopo', JSON.stringify(a));
  if (a.level !== 'safe') {
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) {
        const tm = w._filoTabs; const t = tm && tm.tabs.find((x) => x.sbAvviso);
        if (t) tm._sbScelta(t, 'continua');
      }
    });
  }
  console.log('[esplora indietro] invio', await inviaEGuarda(app, page, '/entra'));
});
