// Verifica #3344, giro 1: la password di più parole non arriva ai modelli dove main la toglieva.
// r1: etichetta con parole davanti a «password»; r2: virgolette seguite da un segno; r3: avviso e indicazione troppo larghi.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../src/shared/pavimento.js');
const C = require('../../../src/main/services/correttoreRiservati.js');

const R1 = {
  'etichetta «Wi-Fi password:»': 'Wi-Fi password:\nNyckel 2024 casa',
  'etichetta «La password del wifi è:»': 'La password del wifi è:\nNyckel 2024 casa',
  'etichetta «Nuova password:» dopo una riga vuota': 'Nuova password:\n\nNyckel 2024 casa',
  'etichetta «Admin password:» e frase fra virgolette': 'Admin password:\n"Nyckel 2024 casa"',
  'etichetta «Router password:» sotto un altro campo': 'Utente: mario\nRouter password:\nNyckel 2024 casa',
};
for (const [nome, testo] of Object.entries(R1)) {
  test(`r1 ${nome}: la frase sulla riga sotto non arriva ai modelli`, () => {
    expect(P.oscura(testo)).not.toMatch(/Nyckel|2024/);
    expect(C.oscura(testo)).not.toMatch(/Nyckel|2024/);
  });
}

const R2 = {
  'col punto dopo le virgolette': 'Password:\n"Nyckel 2024 casa".',
  'con la virgola dopo le virgolette': 'Password:\n"casa mia al mare",',
  'col punto dopo le caporali': 'Password:\n«casa mia al mare».',
};
for (const [nome, testo] of Object.entries(R2)) {
  test(`r2 frase fra virgolette sotto l'etichetta ${nome}: non arriva ai modelli`, () => {
    expect(P.oscura(testo)).not.toMatch(/Nyckel|casa mia/);
    expect(C.oscura(testo)).not.toMatch(/Nyckel|casa mia/);
  });
}

const R3 = {
  'con «campo» e cifre e simbolo': ['Password: Campo Santo 88!', /Santo/],
  'con «field» e un anno': ['Password: Field of Dreams 1989', /Dreams/],
  'con «fields» e cifre': ['Password: strawberry fields forever 67', /strawberry|forever/],
  'con «password» dentro e cifre': ['Password: password del gatto 77', /gatto/],
  'con «nome della» in testa e cifre': ['Password:\nIl nome della rosa 1980', /rosa/],
};
for (const [nome, [testo, segno]] of Object.entries(R3)) {
  test(`r3 frase-password ${nome}: non passa per un avviso del modulo`, () => {
    expect(P.oscura(testo)).not.toMatch(segno);
  });
}
