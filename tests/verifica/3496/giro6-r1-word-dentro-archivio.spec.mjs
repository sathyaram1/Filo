// #3496, giro 6: un documento Word o LibreOffice dentro un archivio.

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { archivio } from '../../helpers/archivi.mjs';
import { docx, odt } from '../../helpers/documentiFinti.mjs';

for (const [nome, dati] of [['contratto.docx', docx(['Contratto di affitto'])], ['verbale.odt', odt(['Verbale di affitto'])]]) {
  test(`r1 ${nome} dentro un archivio si apre nella pagina dei documenti, senza estrarlo`, async ({ app }) => {
    await app.evaluate(({ shell }) => { shell.openPath = async () => ''; });
    const dir = cartellaInCasa('filo-v6-');
    const zip = await archivio(join(dir, 'pratica.zip'), { [nome]: dati, 'nota.txt': 'ciao' });
    await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, zip);
    const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'l\'archivio non si è aperto');
    await page.locator(`.ct-riga[data-nome="${nome}"]`).click();
    await aspettaFinestra(app, (w) => w.url().startsWith('filo://documento/'), `${nome} non si è aperto in Filo`);
    expect(readdirSync(dir)).toEqual(['pratica.zip']);
  });
}
