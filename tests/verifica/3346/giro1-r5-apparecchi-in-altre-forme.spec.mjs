// Verifica #3346, giro 1, r5: il codice con le lettere di un apparecchio fuori dall'elenco delle marche non arriva al
// modello nemmeno detto in inglese, come etichetta o fatto di sole lettere; con le cifre queste frasi lo tolgono già.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../src/shared/pavimento.js');

const VIA = [
  ['My Kindle code is Mela77', 'Mela77'],
  ['My Garmin code is Mela77', 'Mela77'],
  ['Codice Kindle: Mela77', 'Mela77'],
  ['Kindle: codice Mela77', 'Mela77'],
  ['Il codice del mio Garmin è MelaVerde', 'MelaVerde'],
  ['Il codice dello smartwatch è MelaVerde', 'MelaVerde'],
];

for (const [frase, v] of VIA) {
  test(`r5 «${frase}»: il codice non arriva al modello`, () => {
    expect(P.oscura(frase)).not.toContain(v);
  });
}
