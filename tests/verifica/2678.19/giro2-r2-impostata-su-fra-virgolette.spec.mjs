// #2678.19, giro 2 — la password fra virgolette dopo «su» in forma attiva: su main coperta.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['guardianoStatico', 'urlExfil', 'riservatiNelTesto', 'pavimento']) require(`../../../src/shared/${m}.js`);
const P = globalThis.SN_PAVIMENTO;

for (const t of ['ho impostato la password su «mela verde»', 'ho messo la password su «mela verde»', 'ho cambiato la password del wifi su «mela verde»']) {
  test(`r2 la password fra virgolette non arriva al modello: «${t}»`, () => { expect(P.oscura(t)).not.toContain('mela verde'); });
}
