// Verifica #1816 giro 2, rilievo 5 (era il settimo del giro 1, ancora aperto): «rn si legge m, vv si legge w» è scritta
// in due punti del controllo all'apertura; una coppia nuova messa in uno solo farebbe divergere sosia e blocco.
import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..', '..');

test('r5 la lettura delle coppie di lettere finte sta in un posto solo', () => {
  const dir = join(ROOT, 'src/main/services/safebrowse');
  const file = [...readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => join(dir, f)), join(ROOT, 'src/shared/linkSospetto.js')];
  const posti = file.flatMap((f) => (readFileSync(f, 'utf8').match(/\/rn\/g/g) || []).map(() => f.slice(ROOT.length + 1)));
  expect(posti.length, posti.join(', ')).toBeLessThanOrEqual(1);
});
