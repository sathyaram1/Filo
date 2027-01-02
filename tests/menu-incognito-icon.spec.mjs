// Feedback 31C6: la finestra in incognito si apre anche da un'icona, non solo da Impostazioni: sta nell'elenco del «+»
// della barra laterale, e cliccata la apre davvero.

import { test, expect } from './fixtures/electron.mjs';
import { elencoDellaBarra } from './helpers/barra.mjs';

test("dall'elenco del «+» l'icona incognito apre una finestra incognito", async ({ openTab, testServer, app }) => {
  await testServer.openReady(openTab, '<!doctype html><html><body><h1>Una pagina qualunque</h1></body></html>');
  const barra = await elencoDellaBarra(app);
  await barra.locator('#elenco .cosa[data-id="incognito"]').click();
  // La finestra incognito carica filo://shell/shell.html?incognito=1.
  await expect.poll(() => app.windows().some((w) => w.url().includes('incognito=1')), { timeout: 5000 }).toBe(true);
});
