// #2678.19, giro 1 — la password vecchia e la nuova fra virgolette dopo «è stata cambiata da … a …»: su main coperte.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['guardianoStatico', 'urlExfil', 'riservatiNelTesto', 'pavimento']) require(`../../../src/shared/${m}.js`);
const P = globalThis.SN_PAVIMENTO;

for (const t of ['La password è stata cambiata da «Mela! Verde77» a «Gatto! Nero88»',
  'la password del wifi è stata modificata da «Mela! Verde77» a «Gatto! Nero88»',
  'la password del wifi è stata cambiata da «gatto nero» a «micio bianco»']) {
  test(`r4 nessuna delle due password arriva al modello: «${t}»`, () => {
    expect(P.oscura(t)).not.toMatch(/Mela|Gatto|gatto nero|micio bianco/);
  });
}
