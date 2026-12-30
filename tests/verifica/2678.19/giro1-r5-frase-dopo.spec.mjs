// #2678.19, giro 1 — la password nuova detta nella frase dopo, col pronome davanti al verbo di cambio.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['guardianoStatico', 'urlExfil', 'riservatiNelTesto', 'pavimento']) require(`../../../src/shared/${m}.js`);
const P = globalThis.SN_PAVIMENTO;
const V = 'Mela!Verde77';

for (const t of [`la password è scaduta, la cambio in ${V}`, `la password è debole, la cambierò in ${V}`, `vorrei una nuova password, la metto a ${V}`]) {
  test(`r5 la password nuova non arriva al modello: «${t}»`, () => { expect(P.oscura(t)).not.toContain(V); });
}
