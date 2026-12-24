// Giro 2 di #3254, rilievo 6: la stima detta in chat e quella accanto all'interruttore sono la stessa.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const radice = new URL('../../../', import.meta.url);
const costo = (file, riga) => {
  const r = readFileSync(new URL(file, radice), 'utf8').split('\n').find((x) => riga.test(x));
  return r && (r.match(/circa ([\d,]+) \$ al mese/) || [])[1];
};

test('r6 lo stesso costo al mese in Preferenze e a parole', () => {
  const inPreferenze = costo('src/pages/preferences/preferences.html', /Riconosci le schede pubblicitarie/);
  expect(inPreferenze).toBeTruthy();
  expect(costo('src/shared/preferences.js', /una scheda di un altro sito, un modello dice/)).toBe(inPreferenze);
});
