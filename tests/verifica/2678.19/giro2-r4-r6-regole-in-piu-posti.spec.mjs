// #2678.19, giro 2 — le regole scritte in più posti: il pronome davanti al verbo (PIN e uscite), «auf» e «para», gli infiniti.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['guardianoStatico', 'urlExfil', 'riservatiNelTesto', 'pavimento']) require(`../../../src/shared/${m}.js`);
const P = globalThis.SN_PAVIMENTO;
const G = globalThis.SN_GUARDIANO_STATICO;

for (const t of ['il pin lo cambio in 4821', 'il pin te lo cambio in 4821']) {
  test(`r4 il PIN col pronome davanti al verbo non arriva al modello: «${t}»`, () => { expect(P.oscura(t)).not.toContain('4821'); });
}
for (const t of ['la password la cambio in Mela!Verde77', 'la password è scaduta, la cambio in Mela!Verde77', 'cambia pass in Mela!Verde77']) {
  test(`r4 il controllo in uscita la riconosce: «${t}»`, () => {
    expect(G.segretiInUscita(t).map((x) => x.valore)).toContain('Mela!Verde77');
  });
}
for (const [t, v] of [['setze das Passwort auf Sommer2024', 'Sommer2024'], ['mude a senha para Girassol2024', 'Girassol2024']]) {
  test(`r5 la password nuova senza simboli non arriva al modello: «${t}»`, () => { expect(P.oscura(t)).not.toContain(v); });
}
for (const t of ['Configurare la password: apri Impostazioni', 'Rimpiazzare la password: apri Impostazioni']) {
  test(`r6 il titolo di una guida non copre la prima parola dei passi: «${t}»`, () => { expect(P.oscura(t)).toBe(t); });
}
