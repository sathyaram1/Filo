// Verifica #3352, giro 1: un file di codice lungo pieno di nomi di password, codici e apparecchi in molte lingue
// (il modulo che toglie i dati riservati, 115.000 caratteri) costa ancora secondi al filtro prima dell'invio.
// Un file di codice qualunque della stessa lunghezza ne costa meno di uno: qui si chiede lo stesso ordine.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const P = require('../../../src/shared/pavimento.js');
const file = readFileSync(require.resolve('../../../src/shared/pavimento.js'), 'utf8').slice(0, 115000);

test('r1 il file di codice fitto di etichette da 115.000 caratteri passa il filtro in meno di un secondo e mezzo', () => {
  P.oscura('la password è tramonto42 e il pin 4821');
  P.oscura(file.slice(0, 2000));
  const t0 = performance.now();
  P.oscura(file);
  const ms = performance.now() - t0;
  expect(ms, `${Math.round(ms)} ms`).toBeLessThan(1500);
});
