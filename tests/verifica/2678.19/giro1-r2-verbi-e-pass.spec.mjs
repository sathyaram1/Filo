// #2678.19, giro 1 — verbi di cambio ancora fuori dall'elenco, e «pass» senza articolo letto ancora meno di «la pass».

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['guardianoStatico', 'urlExfil', 'riservatiNelTesto', 'pavimento']) require(`../../../src/shared/${m}.js`);
const P = globalThis.SN_PAVIMENTO;
const V = 'Mela!Verde77';

for (const t of [`configura la password a ${V}`, `ho rimesso la password a ${V}`, `la password è tornata a ${V}`,
  `trasforma la password in ${V}`, `ho fissato la password a ${V}`, `password switched to ${V}`]) {
  test(`r2 la password nuova non arriva al modello: «${t}»`, () => { expect(P.oscura(t)).not.toContain(V); });
}

for (const t of [`pass è cambiata e ora è ${V}`, `ho cambiato pass e ora è ${V}`, `pass l'ho cambiata in ${V}`, `pass deve ancora essere ${V}`]) {
  test(`r3 «pass» senza articolo vale come «la pass»: «${t}»`, () => {
    expect(P.oscura(t.replace('pass', 'la pass')), 'con l\'articolo è coperta').not.toContain(V);
    expect(P.oscura(t)).not.toContain(V);
  });
}
