// La strada per aprire un documento nelle prove del giro 2 (#3494).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { docx, odt } from '../../helpers/documentiFinti.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

export { test, expect, docx, odt };

export async function apri(app, nome, dati) {
  const percorso = join(cartellaTemporanea('filo-documento-'), nome);
  writeFileSync(percorso, dati);
  await app.evaluate(({ app: a }, f) => { a.emit('second-instance', {}, ['electron', '.', f], process.cwd()); }, percorso);
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://documento/') && !w.isClosed(), 'il documento non si è aperto');
  await expect.poll(() => page.evaluate(() => !!(window.__filoDocumento && window.__filoDocumento.pronto))).toBe(true);
  return page;
}
