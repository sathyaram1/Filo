// #1806.2 giro 1 — le porte della segnalazione: ricarica, «Riprova» e Indietro/Avanti dentro l'accesso lasciano la
// scheda all'accesso (il profilo la riporta davanti, chiusa annulla, un rifiuto di Google si vede ancora).
import { test, expect } from '../../fixtures/electron.mjs';
import { googleFinto, schedeSu, indirizzoDellAccesso } from '../../helpers/googleFinto.mjs';

async function avviaAccesso(shell) {
  await shell.evaluate(() => { window.__esito = window.filoShell.auth.signIn(); });
}
const tornaAllaScheda = (app) => app.evaluate(() => {
  const M = process.getBuiltinModule('module');
  const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
  return M._cache[k].exports.tornaAllaScheda();
});
const attiva = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activeId);
const urlDi = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const t = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.find((x) => x.id === i);
  try { return t ? t.view.webContents.getURL() : 'chiusa'; } catch (_) { return ''; }
}, id);
async function paginaDi(app, prefisso) {
  await expect.poll(() => app.windows().some((w) => { try { return w.url().startsWith(prefisso); } catch (_) { return false; } }), { timeout: 10_000 }).toBe(true);
  return app.windows().find((w) => { try { return w.url().startsWith(prefisso); } catch (_) { return false; } });
}

// Dopo il passo: il profilo riporta davanti la scheda, e chiuderla dice «Accesso annullato».
async function restaDellAccesso(app, shell, id) {
  await shell.evaluate(() => window.filoShell.tabs.open('filo://history/history.html'));
  await expect.poll(() => attiva(app)).not.toBe(id);
  expect(await tornaAllaScheda(app), 'il clic sul profilo non riporta più la scheda dell\'accesso').toBe(true);
  await expect.poll(() => attiva(app)).toBe(id);
  await shell.evaluate((i) => window.filoShell.tabs.close(i), id);
  const r = await shell.evaluate(() => Promise.race([window.__esito, new Promise((ok) => setTimeout(() => ok({ code: 'in attesa' }), 3000))]));
  expect(r.code, 'chiusa la scheda dell\'accesso, l\'accesso resta in attesa').toBe('annullato');
}

const loginAziendale = (testServer) => testServer.html(`<title>Login aziendale</title><button id="entra">Entra</button>
<script>document.getElementById('entra').onclick = () => { location.href = new URLSearchParams(location.search).get('torna'); };</script>`)
  .replace('127.0.0.1', 'blocked.test');

async function sulLoginAziendale(app, shell, testServer, torna = null) {
  const pagina = await googleFinto(app, testServer);
  await avviaAccesso(shell);
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  const azienda = loginAziendale(testServer);
  const google = await paginaDi(app, pagina + '?');
  await google.evaluate(([a, t]) => { location.href = a + '?torna=' + encodeURIComponent(t || location.href); }, [azienda, torna]);
  await paginaDi(app, azienda);
  return { pagina, scheda, azienda };
}

test('ricarica sul login dell\'azienda: la scheda resta dell\'accesso', async ({ app, shell, testServer }) => {
  const { scheda, azienda } = await sulLoginAziendale(app, shell, testServer);
  await shell.evaluate((id) => window.filoShell.tabs.reload(id), scheda.id);
  await new Promise((r) => setTimeout(r, 1500));
  expect(await urlDi(app, scheda.id)).toContain(azienda.split('?')[0]);
  await restaDellAccesso(app, shell, scheda.id);
});

test('ricarica sul login dell\'azienda, poi Google rifiuta la scheda: Filo se ne accorge', async ({ app, shell, testServer }) => {
  const rifiuto = `${new URL(testServer.html('x', { pubblico: true })).origin}/v3/signin/rejected?rrk=46`;
  const { scheda, azienda } = await sulLoginAziendale(app, shell, testServer, rifiuto);
  await shell.evaluate((id) => window.filoShell.tabs.reload(id), scheda.id);
  await new Promise((r) => setTimeout(r, 1500));
  const login = await paginaDi(app, azienda);
  await login.locator('#entra').click();
  await expect.poll(() => app.evaluate(() => globalThis.__aperture.length), { timeout: 10_000, message: 'il rifiuto di Google passa inosservato' }).toBe(1);
});

for (const via of ['Riprova', 'ricarica']) {
  test(`login dell'azienda che non si carica, poi «${via}» dalla pagina d'errore: la scheda resta dell'accesso`, async ({ app, shell, testServer }) => {
    const pagina = await googleFinto(app, testServer);
    await avviaAccesso(shell);
    await indirizzoDellAccesso(app, pagina);
    const [scheda] = await schedeSu(app, pagina);
    const google = await paginaDi(app, pagina + '?');
    await google.evaluate(() => { location.href = 'http://blocked.test:9/sso'; });
    await expect.poll(() => urlDi(app, scheda.id), { timeout: 10_000 }).toMatch(/^filo:/);
    if (via === 'Riprova') {
      const errore = await paginaDi(app, await urlDi(app, scheda.id));
      await errore.locator('#err-retry').click();
    } else {
      await shell.evaluate((id) => window.filoShell.tabs.reload(id), scheda.id);
    }
    await new Promise((r) => setTimeout(r, 2500));
    expect(await urlDi(app, scheda.id)).toMatch(/^filo:/);
    await restaDellAccesso(app, shell, scheda.id);
  });
}

test('Indietro da Google al login dell\'azienda: la scheda resta dell\'accesso', async ({ app, shell, testServer }) => {
  const { scheda, azienda } = await sulLoginAziendale(app, shell, testServer);
  const login = await paginaDi(app, azienda);
  await login.locator('#entra').click();
  await expect.poll(() => urlDi(app, scheda.id)).not.toContain('blocked.test');
  await shell.evaluate((id) => window.filoShell.tabs.back(id), scheda.id);
  await expect.poll(() => urlDi(app, scheda.id)).toContain('blocked.test');
  await restaDellAccesso(app, shell, scheda.id);
});

// Due pagine di Google a pagina intera (scelta dell'account, consenso); la prima cambia indirizzo da sé, come fa Google.
for (const modo of ['', 'pushState', 'replaceState']) {
  test(`Indietro e Avanti fra due pagine di Google${modo ? ` (la prima con ${modo})` : ''}: la scheda resta dell'accesso`, async ({ app, shell, testServer }) => {
    const pagina = await googleFinto(app, testServer);
    await avviaAccesso(shell);
    await indirizzoDellAccesso(app, pagina);
    const [scheda] = await schedeSu(app, pagina);
    const consenso = testServer.html('<title>Consenso</title><p>consenso</p>', { pubblico: true });
    const muta = modo ? `history.${modo}(null, '', location.pathname + '?passo=scelta&dsh=' + Date.now());` : '';
    const scelta = testServer.html(`<title>Scelta</title><a id="avanti" href="${consenso}">Avanti</a><script>${muta}</script>`, { pubblico: true });
    const google = await paginaDi(app, pagina + '?');
    await google.evaluate((u) => { location.href = u; }, scelta);
    const s = await paginaDi(app, scelta.split('?')[0]);
    if (modo) await expect.poll(() => s.url()).toContain('passo=scelta');
    await s.locator('#avanti').click();
    await expect.poll(() => urlDi(app, scheda.id)).toBe(consenso);
    await shell.evaluate((id) => window.filoShell.tabs.back(id), scheda.id);
    await expect.poll(() => urlDi(app, scheda.id)).not.toBe(consenso);
    await shell.evaluate((id) => window.filoShell.tabs.forward(id), scheda.id);
    await expect.poll(() => urlDi(app, scheda.id)).toBe(consenso);
    await shell.evaluate((id) => window.filoShell.tabs.back(id), scheda.id);
    await expect.poll(() => urlDi(app, scheda.id)).not.toBe(consenso);
    await restaDellAccesso(app, shell, scheda.id);
  });
}
