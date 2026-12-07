// Verifica #2817.4, giro 1, rilievo 1: il controllo del genere ferma il participio dopo «essere» e dopo «sei» anche
// con in mezzo «mai», «nemmeno», «neanche», e nelle forme «esserne/essertene». Logica pura: la regola si legge dal
// controllo stesso, così la prova segue quello che il controllo ferma davvero.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());

function regola() {
  const src = readFileSync(join(ROOT, 'tests', 'unit', 'genereUtente.test.mjs'), 'utf8');
  const da = src.indexOf('const AGG');
  const fine = "].join('|'));";
  const a = src.indexOf(fine, da) + fine.length;
  expect(da, 'la regola del genere non si trova più nel controllo').toBeGreaterThan(-1);
  return new Function(`${src.slice(da, a)}\nreturn GENERATE;`)();
}

test('r1 un avverbio fra «essere/sei» e il participio non fa passare il maschile', () => {
  const GENERATE = regola();
  const frasi = [
    'navighi senza essere mai tracciato',
    'senza essere nemmeno avvisato',
    'per non essere neanche profilato',
    'Ci sei mai stato?',
    'anche se non te ne sei mai accorto',
    'senza essertene accorto',
  ];
  const passano = frasi.filter((f) => !GENERATE.test(f));
  expect(passano).toEqual([]);
});
