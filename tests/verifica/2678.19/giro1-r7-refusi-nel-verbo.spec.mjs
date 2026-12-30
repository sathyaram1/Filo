// #2678.19, giro 1 — il verbo di cambio scritto con un errore di battitura: la password nuova arriva al modello.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['guardianoStatico', 'urlExfil', 'riservatiNelTesto', 'pavimento']) require(`../../../src/shared/${m}.js`);
const P = globalThis.SN_PAVIMENTO;
const V = 'Mela!Verde77';

for (const t of [`canbia la password in ${V}`, `imposat la password a ${V}`, `ho resetato la password a ${V}`]) {
  test(`r7 la password nuova non arriva al modello: «${t}»`, () => { expect(P.oscura(t)).not.toContain(V); });
}
