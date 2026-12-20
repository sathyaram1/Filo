// Verifica #3336, giro 1: i nomi composti del CVV scritti attaccati, e quelli del PIN, si leggono come quelli della password.
// r4: cardCvv, CardCVV e pin_code, in riga e in colonna.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../src/shared/pavimento.js');
const C = require('../../../src/main/services/correttoreRiservati.js');
const alCorrettore = (campo) => C.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;

const R4 = {
  'cardCvv in riga': ['cardCvv: 847', '847'],
  'CardCVV in riga': ['CardCVV: 847', '847'],
  'colonna cardCvv': ['| Nome | cardCvv |\n|---|---|\n| Mario | 847 |', '847'],
  'pin_code in riga': ['pin_code: 4829', '4829'],
  'colonna pin_code': ['| Carta | pin_code |\n|---|---|\n| Visa | 4829 |', '4829'],
};
for (const [nome, [testo, segreto]] of Object.entries(R4)) {
  test(`r4 ${nome}: il valore non passa da nessuno dei due cancelli`, () => {
    expect(P.oscura(testo), 'cancello dei modelli').not.toContain(segreto);
    expect(alCorrettore(testo), 'correttore').not.toContain(segreto);
  });
}
