// Verifica #1809, giro 2: «Dati in chiaro» deve seguire quello che il browser fa davvero col modulo.
// r1: un meta con l'upgrade fuori dalla testata il browser lo ignora, e l'avviso deve restare; r2: una pagina con l'upgrade
// che cambia indirizzo da sé (pushState) cifra il modulo, e l'avviso non deve comparire.
import { test, expect } from '../../fixtures/electron.mjs';
import { chiudiLaRete } from '../../helpers/reteChiusa.mjs';

const MODULO = (azione) => `<form id="f" action="${azione}" method="post">`
  + '<input name="utente" value="io"><input type="password" name="pw" value="segreta"><button>Entra</button></form>';

async function servi(app, pagine) {
  await chiudiLaRete(app);
  await app.evaluate(async ({ session }, pg) => {
    globalThis.__invii = [];
    const risposta = (req) => {
      const u = new URL(req.url);
      if (req.method === 'POST') globalThis.__invii.push(req.url);
      const p = pg[u.hostname + u.pathname];
      if (p) return new Response(p.corpo, { headers: { 'content-type': 'text/html; charset=utf-8', ...(p.headers || {}) } });
      if (Object.keys(pg).some((k) => k.startsWith(u.hostname + '/'))) return new Response('ok', { headers: { 'content-type': 'text/html' } });
      return globalThis.__reteChiusa.resto(req);
    };
    for (const s of ['http', 'https']) {
      try { session.defaultSession.protocol.unhandle(s); } catch (_) {}
      session.defaultSession.protocol.handle(s, risposta);
    }
    globalThis.SN_SAFEBROWSE.setProviders({
      gsb: null, ct: null, sandbox: null, rdap: async () => 3000, llm: async () => ({ suspicious: false, reason: null }),
    });
  }, pagine);
}

const titoloScheda = (app, host) => app.evaluate(({ BrowserWindow }, h) => {
  for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs && w._filoTabs.tabs) || []) {
    let qui = '';
    try { qui = new URL(t.view.webContents.getURL()).hostname; } catch (_) {}
    if (qui === h) return t.sbAvviso?.message?.title || '';
  }
  return null;
}, host);

// Lascia finire i controlli, legge l'avviso, poi invia il modulo: lo schema con cui arriva dice se il browser lo cifra.
async function avvisoEInvio(app, page, host) {
  await new Promise((r) => setTimeout(r, 3500));
  await app.evaluate(() => globalThis.SN_SAFEBROWSE._settled());
  const titolo = await titoloScheda(app, host);
  await page.evaluate(() => document.getElementById('f').submit());
  await expect.poll(() => app.evaluate(() => globalThis.__invii.length), { timeout: 8000 }).toBeGreaterThan(0);
  const invio = await app.evaluate(() => globalThis.__invii[0]);
  return { titolo, invio };
}

test('r1 meta con l\'upgrade scritto fuori dalla testata: il browser invia in chiaro, e «Dati in chiaro» compare', async ({ app, openTab }) => {
  await servi(app, {
    'meta-nel-corpo.it/accesso': {
      corpo: '<title>Accedi</title><body>' + MODULO('http://meta-nel-corpo.it/entra')
        + '<meta http-equiv="Content-Security-Policy" content="upgrade-insecure-requests"></body>',
    },
  });
  const page = await openTab('https://meta-nel-corpo.it/accesso');
  const { titolo, invio } = await avvisoEInvio(app, page, 'meta-nel-corpo.it');
  expect(invio).toBe('http://meta-nel-corpo.it/entra');
  expect(titolo).toBe('Dati in chiaro');
});

test('r2 pagina con l\'upgrade nell\'intestazione che cambia indirizzo da sé e poi mostra l\'accesso: il modulo parte cifrato, nessun «Dati in chiaro»', async ({ app, openTab }) => {
  await servi(app, {
    'app-banca.it/': {
      corpo: '<title>App</title><div id="app">caricamento</div><script>setTimeout(() => { history.pushState({}, "", "/accesso"); '
        + `document.getElementById("app").innerHTML = ${JSON.stringify(MODULO('http://app-banca.it/entra'))}; }, 600);</script>`,
      headers: { 'content-security-policy': 'upgrade-insecure-requests' },
    },
  });
  const page = await openTab('https://app-banca.it/');
  const { titolo, invio } = await avvisoEInvio(app, page, 'app-banca.it');
  expect(invio).toBe('https://app-banca.it/entra');
  expect(titolo).toBe('');
});
