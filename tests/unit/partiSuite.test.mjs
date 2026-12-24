// In quante parti si divide la suite completa in GitHub (#3411): con quattro fisse la suite è cresciuta oltre il tetto di
// ogni parte, e per settimane un caso su quattro non ha girato.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CASI_PER_PARTE, PARTI_SENZA_MISURA, quanteParti, uscite } from '../../scripts/parti-suite.mjs';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

test('le parti crescono con la suite: nessuna passa i casi di una parte', () => {
  for (const casi of [1, 751, 5823, 7586, 15000]) {
    const n = quanteParti(casi);
    assert.ok(n >= 2 && Number.isInteger(n), `${casi} casi: ${n}`);
    assert.ok(casi / n <= CASI_PER_PARTE, `${casi} casi in ${n} parti`);
  }
  assert.ok(quanteParti(15000) > quanteParti(7586));
});

test('senza la misura la suite gira lo stesso, divisa', () => {
  for (const storto of [undefined, 0, -3, 'tanti', NaN]) assert.equal(quanteParti(storto), PARTI_SENZA_MISURA);
});

test('lanciato come nel workflow stampa la matrice e il totale dalla misura del repo', () => {
  const casi = JSON.parse(readFileSync(resolve(ROOT, 'tests', 'suite-misura.json'), 'utf8')).casi;
  const out = execFileSync(process.execPath, [resolve(ROOT, 'scripts', 'parti-suite.mjs')], { encoding: 'utf8' }).trim();
  assert.equal(out, uscite(quanteParti(casi)));
  const [parti, totale] = out.split('\n').map((r) => r.slice(r.indexOf('=') + 1));
  assert.deepEqual(JSON.parse(parti), Array.from({ length: Number(totale) }, (_, i) => i + 1), 'da 1 senza buchi: una parte saltata è un pezzo di suite mai provato');
});
