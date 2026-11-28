// Verifica #2092 giro 1, rilievo 1: dalla chat «sblocca quella che avevo bloccato» si può fare solo se il modello
// vede nell'elenco delle schede quali sono bloccate.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const schede = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs
  .map((t) => ({ id: t.id, title: t.title, url: t.url, bloccata: t.bloccata })));

test('r1 l\'elenco delle schede che il modello ha davanti dice quale è bloccata', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await openTab(testServer.html('<title>Alfa</title><p>alfa'));
  await openTab(testServer.html('<title>Beta</title><p>beta'));
  const beta = (await schede(shell)).find((t) => t.title === 'Beta').id;
  await app.evaluate(({ BrowserWindow }, id) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.bloccaScheda(id, true);
  }, beta);
  const h = (await schede(shell)).find((t) => String(t.url).startsWith('filo://newtab'));
  await shell.evaluate((id) => window.filoShell.tabs.activate(id), h.id);
  await modelloFinto(app, [{ text: 'ok' }]);
  await chiedi(page, 'sblocca la scheda che avevo bloccato');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBeGreaterThan(0);
  const tutto = JSON.stringify((await chiamateAlModello(app))[0]);
  const riga = (tutto.match(/\d+\. [^\\]*Beta[^\\]*/) || [''])[0];
  const rigaAlfa = (tutto.match(/\d+\. [^\\]*Alfa[^\\]*/) || [''])[0];
  expect(riga, 'la riga di Beta in TAB APERTE').not.toBe('');
  expect(riga, 'la riga di Beta non dice che è bloccata').toMatch(/bloccat/i);
  expect(rigaAlfa, 'Alfa non è bloccata').not.toMatch(/bloccat/i);
  await ripristina(app);
});
