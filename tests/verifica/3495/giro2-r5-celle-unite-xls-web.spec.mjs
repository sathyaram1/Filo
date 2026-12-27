// #3495 giro 2, r5 — un .xls che dentro è una tabella web, con una cella unita su due righe: le altre celle restano al loro posto.

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test('r5 sotto una cella unita su due righe gli importi restano nella colonna degli importi', async ({ app }) => {
  const file = join(cartellaInCasa('filo-foglio-'), 'esportato.xls');
  writeFileSync(file, '<table><tr><th>Reparto</th><th>Voce</th><th>Euro</th></tr>'
    + '<tr><td rowspan="2">Cucina</td><td>Piano</td><td>10,50</td></tr><tr><td>Forno</td><td>20,00</td></tr>'
    + '<tr><td>Bagno</td><td>Vasca</td><td>30,00</td></tr></table>');
  await home(app);
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  const page = await aspettaFinestra(app, (w) => /^filo:\/\/foglio\//.test(w.url()), 'il foglio non si è aperto nel lettore');
  await expect(page.locator('.fg-corpo .fg-riga').first()).toBeVisible();
  await page.locator('.fg-t', { hasText: 'Euro' }).click({ modifiers: ['ControlOrMeta'] });
  await expect(page.locator('#stato')).toContainText(/somma\s*60,50/);
});
