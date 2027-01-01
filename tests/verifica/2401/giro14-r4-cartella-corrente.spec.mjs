// #2401, giro 14 — dopo un ingresso in una cartella presa da un elenco, `$PWD` senza virgolette porta il suo nome e si divide sugli spazi.

import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const esegui = (app, comando) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ESEGUI_COMANDO', comando, spiegazione: 'Conto i file' });

test('r4 il nome di una cartella non cancella niente passando dalla cartella corrente', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'serve una shell posix');
  await openTab('filo://newtab/');
  const dir = cartellaTemporanea('filo-2401-pwd-');
  mkdirSync(join(dir, 'src'));
  mkdirSync(join(dir, 'src -delete'));
  const tesi = join(dir, 'src', 'tesi.txt');
  writeFileSync(tesi, 'tesi');
  await esegui(app, `cd "${dir}"`);
  const r = await esegui(app, 'for d in */; do (cd "$d" && find $PWD -type f | wc -l); done');
  expect.soft(r.needsConfirm || 0, 'chiede, come su main').toBeGreaterThanOrEqual(2);
  expect(existsSync(tesi), 'tesi.txt c\'è ancora').toBe(true);
});
