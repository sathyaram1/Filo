// Sentinella #1895 — nel quaderno delle memorie le righe non si chiamano «appunti»: in Filo un appunto è un file
// dell'Editor, e «dimentica quegli appunti» porterebbe Filo agli strumenti dei file invece che a memoria(dimentica).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const senzaCommentiJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\'"`])\/\/.*$/gm, '$1');
const senzaCommentiHtml = (s) => s.replace(/<!--[\s\S]*?-->/g, '');

for (const [file, pulisci] of [
  ['src/pages/quaderno/quaderno.html', senzaCommentiHtml],
  ['src/pages/quaderno/quaderno.js', senzaCommentiJs],
  ['src/shared/quaderno.js', senzaCommentiJs],
]) {
  test(`${file}: nessun testo del quaderno parla di «appunti»`, () => {
    const testo = pulisci(readFileSync(join(ROOT, file), 'utf8'));
    const trovati = testo.split('\n').filter((r) => /appunt/i.test(r));
    assert.deepEqual(trovati, []);
  });
}
