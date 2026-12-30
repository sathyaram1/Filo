// #2678.19, giro 1 — «pass» senza articolo è letto ancora meno di «la pass».

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['guardianoStatico', 'urlExfil', 'riservatiNelTesto', 'pavimento']) require(`../../../src/shared/${m}.js`);
const P = globalThis.SN_PAVIMENTO;
const V = 'Mela!Verde77';

for (const t of [`pass è cambiata e ora è ${V}`, `ho cambiato pass e ora è ${V}`, `pass l'ho cambiata in ${V}`, `pass deve ancora essere ${V}`]) {
  test(`r3 «pass» senza articolo vale come «la pass»: «${t}»`, () => {
    expect(P.oscura(t.replace('pass', 'la pass')), 'con l\'articolo è coperta').not.toContain(V);
    expect(P.oscura(t)).not.toContain(V);
  });
}
