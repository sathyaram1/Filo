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

  // Aggiunge i moduli che la home ha preso coi suoi <script> e che quindi il suo preload non aveva chiesto.
  await montata(await openTab('filo://downloads/downloads.html'));
  await expect.poll(quando, { timeout: 20_000, message: 'nessuna pagina ha lasciato il codice compilato' }).toBeGreaterThan(0);
  let ultimo = -1;
  await expect.poll(() => { const ora = quando(); const fermo = ora === ultimo; ultimo = ora; return fermo; },
    { timeout: 20_000, intervals: [4000] }).toBe(true);

  const page = await openTab('filo://history/history.html');
  await montata(page);
  await page.locator('body').click({ button: 'right', position: { x: 300, y: 300 } });
  await expect(menuDi(page).locator('.sn-menu')).toBeVisible();

  const terza = await openTab('filo://downloads/downloads.html');
  await montata(terza);
  const prima = quando();
  await terza.waitForTimeout(4000);
  expect(quando(), 'una pagina già vista ha ricompilato e riscritto: la cache non è stata presa').toBe(prima);
});
