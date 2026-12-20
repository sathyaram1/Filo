// Verifica #3344, giro 2: sotto «Password:» la frase fra virgolette seguita da parole, o da un segno dopo virgolette
// diverse da quelle più comuni, arriva ai modelli.
// Su main veniva tolta, sulla stessa riga dell'etichetta viene tolta.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../../src/shared/pavimento.js');
const C = require('../../../src/main/services/correttoreRiservati.js');

const R1 = {
  'seguita da «grazie»': 'Password:\n"casa mia al mare" grazie',
  'seguita da un trattino e una frase': 'Password:\n"casa mia al mare" - cambiala presto',
  'fra caporali seguita da parole': 'Password:\n«casa mia al mare» tutto minuscolo',
  'seguita dal punto e da un\'altra frase': 'Password:\n"casa mia al mare". Grazie',
  'sotto «Wi-Fi password:»': 'Wi-Fi password:\n"Nyckel 2024 casa" ciao',
  'fra virgolette tedesche seguite dal punto': 'Passwort:\n„Nyckel 2024 casa“.',
  'fra virgolette singole basse seguite dal punto': 'Password:\n‹casa mia al mare›.',
  'fra virgolette ad angolo seguite dal punto': 'Password:\n「casa mia al mare」。',
};
for (const [nome, testo] of Object.entries(R1)) {
  test(`r1 frase fra virgolette sotto l'etichetta ${nome}: non arriva ai modelli`, () => {
    expect(P.oscura(testo)).not.toMatch(/casa mia|Nyckel/);
    expect(C.oscura(testo)).not.toMatch(/casa mia|Nyckel/);
  });
}
