// #1343 — ogni voce della barra laterale ha il suo disegno: nell'elenco del «+» stanno tutte insieme, e due voci con lo
// stesso ingranaggio fanno cose diverse.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src/shared/disposizioneIcone.js'));
const D = globalThis.SN_DISPOSIZIONE_ICONE;

test('due voci della barra laterale non hanno mai lo stesso disegno', () => {
  const di = new Map();
  for (const [id, d] of Object.entries(D.ICONE)) {
    assert.ok(!di.has(d.icona), `«${id}» ha lo stesso disegno di «${di.get(d.icona)}»`);
    di.set(d.icona, id);
  }
});
