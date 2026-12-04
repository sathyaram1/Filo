// Verifica #1806, giro 1, rilievo 1: la scheda dell'accesso con Google portata su una pagina di Filo resta di servizio.
import { test, expect } from '../../fixtures/electron.mjs';
import { googleFinto, schedeSu, indirizzoDellAccesso } from '../../helpers/googleFinto.mjs';

test('r1 la scheda d\'accesso portata sulla home di Filo è dell\'utente: chiusa, nessun «Accesso annullato»', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await shell.evaluate(() => { window.__esito = window.filoShell.auth.signIn(); });
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  await shell.evaluate((id) => window.filoShell.tabs.navigate(id, 'filo://newtab/'), scheda.id);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, id) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const t = w._filoTabs.tabs.find((x) => x.id === id);
    return t ? String(t.url || '') : 'chiusa';
  }, scheda.id), { timeout: 8000 }).toMatch(/^filo:\/\/newtab/);
  await shell.evaluate(() => { window.__chiuso = null; window.__esito.then((r) => { window.__chiuso = r; }, (e) => { window.__chiuso = { errore: String(e && e.message) }; }); });
  await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);
  await new Promise((r) => setTimeout(r, 1500));
  expect(await shell.evaluate(() => window.__chiuso), 'una scheda che mostra la home non annulla l\'accesso').toBe(null);
});
