// #3183: le pagine interne riusano il codice compilato che una pagina di prima ha lasciato nella cartella dei dati, e
// dentro Filo lavora come sempre. Logica: src/preload/codice-compilato.js, prove unit in codiceCompilato.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { menuDi } from './helpers/menuContestuale.mjs';

const montata = (page) => page.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1');

test('la seconda pagina interna riprende il codice della prima, e il tasto destro apre il menu', async ({ app, openTab }) => {
  const dati = await app.evaluate(({ app: a }) => a.getPath('userData'));
  const pacco = join(dati, 'codice-compilato', 'pagine.bin');
  const quando = () => { try { return statSync(pacco).mtimeMs; } catch (_) { return 0; } };
  // Una pagina scrive un paio di secondi dopo essersi montata: fermo per quattro vuol dire che hanno finito tutte.
  const fermo = async () => {
    let ultimo = -1;
    await expect.poll(() => { const ora = quando(); const uguale = ora > 0 && ora === ultimo; ultimo = ora; return uguale; },
      { timeout: 30_000, intervals: [4000], message: 'nessuna pagina ha lasciato il codice compilato' }).toBe(true);
    return ultimo;
  };

  await montata(await openTab('filo://downloads/downloads.html'));
  const page = await openTab('filo://history/history.html');
  await montata(page);
  const scritto = await fermo();

  const ancora = await openTab('filo://downloads/downloads.html');
  await montata(ancora);
  await ancora.locator('body').click({ button: 'right', position: { x: 300, y: 300 } });
  await expect(menuDi(ancora).locator('.sn-menu')).toBeVisible();
  expect(await fermo(), 'una pagina già vista ha ricompilato e riscritto: la cache non è stata presa').toBe(scritto);
});
