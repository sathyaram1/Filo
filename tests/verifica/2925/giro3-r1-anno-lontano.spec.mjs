// #2925 giro 3, rilievo 1: l'anno detto nella frase o nella pagina, quando la data è lontana da oggi più di quattro
// mesi e quell'anno è uno dei due vicini, non conta: una data sbagliata proprio nell'anno detto non la segna nessuno.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(process.cwd());
for (const f of ['shared/i18n.js', 'shared/contenutoEsterno.js', 'shared/constants.js', 'content/coerenza.js']) require(join(ROOT, 'src', f));
const C = globalThis.SN_COERENZA;

// Segnata dal codice, o mandata al modello col calendario dell'anno detto.
function giudicata(testo, oggi, intorno, anno) {
  return C.dateDi(testo, oggi, intorno).some((s) => (s.daGiudicare
    ? s.daGiudicare.letture.some((l) => l.anni.some((a) => a.anno === anno))
    : /è /.test(String(s.spiegazione || ''))));
}

test('r1 a gennaio 2026, «nel 2025, giovedì 9 luglio»: il 9 luglio 2025 era mercoledì, la data va segnata o al modello', () => {
  expect(giudicata('nel 2025, giovedì 9 luglio, pioveva', new Date(2026, 0, 15), {}, 2025)).toBe(true);
});

test('r1 a dicembre 2026, «nel 2026, mercoledì 9 giugno»: il 9 giugno 2026 era martedì', () => {
  expect(giudicata('nel 2026, mercoledì 9 giugno, pioveva', new Date(2026, 11, 8), {}, 2026)).toBe(true);
});

test('r1 a dicembre 2026, sotto «Diario 2026», «mercoledì 9 giugno»: il 9 giugno 2026 era martedì', () => {
  expect(giudicata('mercoledì 9 giugno, pioveva', new Date(2026, 11, 8), { titolo: 'Diario 2026' }, 2026)).toBe(true);
});
