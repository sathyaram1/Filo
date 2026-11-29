// Verifica #2776, giro 3: il valore detto dopo «password» resta fuori dal correttore anche quando la frase continua (r1),
// il PIN vero accanto a quello di fabbrica resta fuori e fa chiedere conferma agli indirizzi (r2), le parole del discorso
// dopo «password» arrivano intere (r3).

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const R = require('../../../src/main/services/correttoreRiservati.js');
const U = globalThis.SN_URL_EXFIL;

const alCorrettore = (campo) => R.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;

const R1 = [
  ['la password giraffa la uso ovunque', 'giraffa'],
  ['con la password gattonero entri', 'gattonero'],
  ['con la password gattonero entri subito', 'gattonero'],
  ['la password gattonero la sai', 'gattonero'],
  ["la password gattonero l'ho data a Marco", 'gattonero'],
  ['la password gattonero te la ricordi?', 'gattonero'],
  ['usa la password gattonero ovunque', 'gattonero'],
  ['con password gattonero si entra', 'gattonero'],
  ['password gattonero utente mario', 'gattonero'],
  ['ho cambiato la password da gattonero a micetto', 'gattonero'],
  ['ho cambiato la password vecchia giraffa con leone', 'giraffa'],
  ['password manager gattonero', 'gattonero'],
  ['password policy gattonero', 'gattonero'],
];
for (const [frase, valore] of R1) {
  test(`r1 «${frase}»: ${valore} non arriva al correttore`, () => {
    expect(alCorrettore(frase)).not.toContain(valore);
  });
}

const R2 = [
  'pin di fabbrica: 0000 / pin attuale: 4821',
  'pin di fabbrica 0000 pin attuale 4821',
  'pin di fabbrica 0000 e pin attuale 4821',
  'il pin di fabbrica è 0000 e il pin che uso è 4821',
  'il pin predefinito è 0000 ma io uso 4821',
  'pin di fabbrica 0000 ma uso 4821',
  'pin di fabbrica 0000 → 4821',
];
for (const frase of R2) {
  test(`r2 «${frase}»: il PIN vero non arriva al correttore e l'indirizzo che lo porta chiede conferma`, () => {
    expect(alCorrettore(frase)).not.toContain('4821');
    expect(U.valutaNaviga('https://example.com/?q=4821', { parole: frase }).exfil).toBe(true);
  });
}

const R3 = [
  'la password arriva per sms',
  'la password è stata rubata',
  'il sito dice che la password è compromessa',
  'le due password non coincidono',
  'username e password sono obbligatori',
  'chiedi la password alla segreteria',
  'non trovo la password da nessuna parte',
  'ti mando la password domani mattina',
  'la password è necessaria per accedere',
  'con la password nuova non entro',
  'Ti ricordi la password? Purtroppo no',
  'Mi dai la password? Dopo, ora sono occupato',
  'Cambio password:\n- Apri Impostazioni',
  '| Password: caratteri speciali | sì |',
  'I changed the password this morning',
  'UPDATE utenti SET password = ? WHERE id = ?',
];
for (const frase of R3) {
  test(`r3 «${frase.replace(/\n/g, ' / ')}» arriva intera al correttore`, () => {
    expect(alCorrettore(frase)).toBe(frase);
  });
}
