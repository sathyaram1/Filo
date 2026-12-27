// #3495 giro 1, r2 — un foglio .ods aperto non fa partire nessuna richiesta verso il web.

import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { zip } from '../../helpers/documentiFinti.mjs';

// Un nome che non esiste: conta la richiesta, non la risposta.
const SPIA = 'https://spia.invalid/aperto.png';

test('r2 un colore scritto nel file con dentro un indirizzo non chiama nessun sito all\'apertura', async ({ app }) => {
  const file = join(cartellaInCasa('filo-foglio-'), 'iscritti.ods');
  writeFileSync(file, zip({
    mimetype: 'application/vnd.oasis.opendocument.spreadsheet',
    'content.xml': '<office:document-content><office:automatic-styles><style:style style:name="ce1" style:family="table-cell">'
      + `<style:table-cell-properties fo:background-color="#ffeeaa url(${SPIA})"/></style:style></office:automatic-styles>`
      + '<office:body><office:spreadsheet><table:table table:name="Iscritti">'
      + '<table:table-row><table:table-cell office:value-type="string"><text:p>Nome</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>Quota</text:p></table:table-cell></table:table-row>'
      + '<table:table-row><table:table-cell table:style-name="ce1" office:value-type="string"><text:p>Anna</text:p></table:table-cell><table:table-cell office:value-type="string"><text:p>si</text:p></table:table-cell></table:table-row>'
      + '</table:table></office:spreadsheet></office:body></office:document-content>',
  }));
  await home(app);
  const chiamate = [];
  app.context().on('request', (r) => { if (r.url().startsWith('https://spia.invalid')) chiamate.push(r.url()); });
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  const page = await aspettaFinestra(app, (w) => /^filo:\/\/foglio\//.test(w.url()), 'il foglio non si è aperto nel lettore');
  await expect(page.locator('.fg-corpo')).toContainText('Anna');
  // Una richiesta parte col disegno della cella: qui le si dà il tempo di uscire.
  await page.waitForTimeout(1500);
  expect(chiamate).toEqual([]);
});
