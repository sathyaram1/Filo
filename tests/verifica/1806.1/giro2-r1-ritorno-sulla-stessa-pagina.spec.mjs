// #1806.1 giro 2 — sul login dell'azienda, una navigazione di Filo che resta sulla pagina dell'accesso (ricarica,
// «Riprova» della pagina d'errore, Indietro dentro l'accesso) non deve rendere la scheda dell'utente.
import { test, expect } from '../../fixtures/electron.mjs';
import { googleFinto, schedeSu, indirizzoDellAccesso } from '../../helpers/googleFinto.mjs';

const AZIENDA = 'login-azienda.test';
test.use({ hostInPiu: [AZIENDA] });

const tornaAllaScheda = (app) => app.evaluate(() => {
  const M = process.getBuiltinModule('module');
  const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
  return M._cache[k].exports.tornaAllaScheda();
});
const finestraSu = (app, prefisso) => app.windows().find((w) => { try { return w.url().startsWith(prefisso); } catch (_) { return false; } });
const urlDellaScheda = (app, id) => app.evaluate(({ BrowserWindow }, id) => {
  for (const w of BrowserWindow.getAllWindows()) {
    const t = w._filoTabs && w._filoTabs.tabs.find((s) => s.id === id);
    if (t) { try { return t.view.webContents.getURL(); } catch (_) { return t.url; } }
  }
  return '';
}, id);

async function sulLoginAzienda(app, shell, testServer, azienda) {
  const pagina = await googleFinto(app, testServer);
  await shell.evaluate(() => { window.__esito = window.filoShell.auth.signIn(); });
  const url = await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  await expect.poll(() => !!finestraSu(app, pagina + '?')).toBe(true);
  await finestraSu(app, pagina + '?').evaluate((a) => { location.href = a; }, azienda + '#' + encodeURIComponent(url));
  await expect.poll(() => urlDellaScheda(app, scheda.id)).toContain(AZIENDA);
  expect(await tornaAllaScheda(app), 'sul login dell\'azienda la scheda è dell\'accesso').toBe(true);
  return { pagina, url, scheda };
}

async function chiusaAnnulla(shell, id) {
  await shell.evaluate((id) => window.filoShell.tabs.close(id), id);
  const stato = await shell.evaluate(() => Promise.race([window.__esito, new Promise((r) => setTimeout(() => r('in attesa'), 3000))]));
  expect(stato, 'chiusa la scheda dell\'accesso, l\'accesso è annullato').not.toBe('in attesa');
}

test('r1 ricaricata sul login dell\'azienda, la scheda resta dell\'accesso', async ({ app, shell, testServer }) => {
  const port = new URL(testServer.origin).port;
  const azienda = `http://${AZIENDA}:${port}/` + testServer.html('<!doctype html><meta charset="utf-8"><p>Login azienda</p>').split('/').pop();
  const { scheda } = await sulLoginAzienda(app, shell, testServer, azienda);
  await shell.evaluate((id) => window.filoShell.tabs.reload(id), scheda.id);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, id) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const t = w._filoTabs && w._filoTabs.tabs.find((s) => s.id === id);
      if (t) return !t.view.webContents.isLoading();
    }
    return false;
  }, scheda.id)).toBe(true);
  expect(await tornaAllaScheda(app), 'ricaricata, è ancora la scheda dell\'accesso').toBe(true);
  await chiusaAnnulla(shell, scheda.id);
});

test('r1 Indietro dalla pagina di Google al login dell\'azienda, la scheda resta dell\'accesso', async ({ app, shell, testServer }) => {
  const port = new URL(testServer.origin).port;
  const azienda = `http://${AZIENDA}:${port}/` + testServer.html('<!doctype html><meta charset="utf-8"><button id="ok">Entra</button><script>document.getElementById("ok").onclick=()=>{location.href=decodeURIComponent(location.hash.slice(1));};</script>').split('/').pop();
  const { pagina, scheda } = await sulLoginAzienda(app, shell, testServer, azienda);
  await finestraSu(app, azienda).locator('#ok').click();
  await expect.poll(() => urlDellaScheda(app, scheda.id)).toContain(new URL(pagina).host);
  await shell.evaluate((id) => window.filoShell.tabs.back(id), scheda.id);
  await expect.poll(() => urlDellaScheda(app, scheda.id)).toContain(AZIENDA);
  expect(await tornaAllaScheda(app), 'tornata indietro dentro l\'accesso, è ancora la sua scheda').toBe(true);
  await chiusaAnnulla(shell, scheda.id);
});

test('r1 Indietro fra due passi della pagina di Google, la scheda resta dell\'accesso', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  const base = new URL(pagina).origin + '/';
  const passo = (t) => base + testServer.html(`<!doctype html><meta charset="utf-8"><p>${t}</p>`).split('/').pop();
  const scelta = passo('Scegli un account');
  const consenso = passo('Consenso');
  await shell.evaluate(() => { window.__esito = window.filoShell.auth.signIn(); });
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  await expect.poll(() => !!finestraSu(app, pagina + '?')).toBe(true);
  await finestraSu(app, pagina + '?').evaluate((a) => { location.href = a; }, scelta);
  await expect.poll(() => urlDellaScheda(app, scheda.id)).toBe(scelta);
  await finestraSu(app, scelta).evaluate((a) => { location.href = a; }, consenso);
  await expect.poll(() => urlDellaScheda(app, scheda.id)).toBe(consenso);
  expect(await tornaAllaScheda(app)).toBe(true);
  await shell.evaluate((id) => window.filoShell.tabs.back(id), scheda.id);
  await expect.poll(() => urlDellaScheda(app, scheda.id)).toBe(scelta);
  expect(await tornaAllaScheda(app), 'tornata al passo prima, è ancora la scheda dell\'accesso').toBe(true);
  await chiusaAnnulla(shell, scheda.id);
});

test('r1 «Riprova» sulla pagina d\'errore del login dell\'azienda, la scheda resta dell\'accesso', async ({ app, shell, testServer }) => {
  // Il login dell'azienda non risponde (porta chiusa): Filo mette la sua pagina d'errore.
  const azienda = `http://${AZIENDA}:1/login`;
  const { scheda } = await sulLoginAzienda(app, shell, testServer, azienda).catch(async () => {
    throw new Error('la pagina d\'errore del login dell\'azienda non è rimasta dell\'accesso');
  });
  await shell.evaluate((id) => window.filoShell.tabs.reload(id), scheda.id);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, id) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const t = w._filoTabs && w._filoTabs.tabs.find((s) => s.id === id);
      if (t) return !t.view.webContents.isLoading();
    }
    return false;
  }, scheda.id)).toBe(true);
  expect(await tornaAllaScheda(app), 'dopo «Riprova» è ancora la scheda dell\'accesso').toBe(true);
  await chiusaAnnulla(shell, scheda.id);
});
