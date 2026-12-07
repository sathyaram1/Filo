// #1689.2 giro 1 — un'unità al plurale senza numero dopo una parola sconosciuta («un paio d'ore») sparisce dalla lettura,
// e il pezzo dopo («e mezza», «e 6 ore») diventa la durata intera. Logica pura: non apre Filo.
import { test, expect } from '@playwright/test';
import '../../../src/shared/politicaModelli.js';
import '../../../src/shared/constants.js';
import '../../../src/shared/preferences.js';

const C = globalThis.SN_CONST;
const P = globalThis.SN_PREF;

test('r1 una quantità senza numero dopo una parola sconosciuta si rifiuta anche al plurale', () => {
  for (const [testo, unita] of [['un paio d\'ore e mezza', 'min'], ['un paio di giorni e mezzo', 'h'],
    ['alcune ore e mezza', 'min'], ['alcuni minuti e mezzo', 's'], ['un paio d\'ore e un quarto', 'min'],
    ['un paio di giorni e 6 ore', 'h'], ['un paio di ore e 10 minuti', 'min']]) {
    const n = C.durataDaTesto(testo, unita);
    expect(Number.isNaN(n), `«${testo}» in ${unita} si rifiuta, non ${n}`).toBe(true);
  }
  expect(P.buildPreferencePartial('ore_inattivita', 'un paio di ore e mezza').rifiuto).toMatch(/non si legge come una durata/);
  expect(P.buildPreferencePartial('messaggi_download', 'un paio d\'ore e mezza')).toBeNull();
  // Quelle con il numero restano giuste.
  expect(C.durataDaTesto('due ore e mezza', 'min')).toBe(150);
  expect(C.durataDaTesto('2 giorni e 6 ore', 'h')).toBe(54);
});
