// Verifica #1051, giro 1, rilievo 2: le prove dei giri passati di altre segnalazioni aprono ancora la posta tolta.
// Rilanciate quando una di quelle si riapre, sarebbero rosse per la rimozione, non per un difetto.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const RADICE = 'tests/verifica';

function file(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? file(p) : (/\.spec\.mjs$/.test(n) ? [p] : []);
  });
}

test('r2 nessuna prova di un giro passato apre la vecchia posta dei feedback', () => {
  const vecchie = file(RADICE)
    .filter((p) => !p.split(path.sep).includes('1051'))
    .filter((p) => /filo:\/\/feedback\/feedback\.html/.test(readFileSync(p, 'utf8')));
  expect(vecchie, 'prove che aprono una pagina che non c\'è più').toEqual([]);
});
