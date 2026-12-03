// #2711 giro 1, rilievo 2 — mentre Filo sistema i collegamenti, la riga d'attesa della chat parla ancora della «barra
// dei siti», che non c'è più. La prova legge le righe d'attesa della home, quelle che la chat mostra mentre lavora.

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r2 la riga d\'attesa dei collegamenti non nomina la barra dei siti', () => {
  const home = readFileSync(resolve(RADICE, 'src/pages/dashboard/dashboard.js'), 'utf8');
  const riga = home.match(/BARRA_SITI:\s*'([^']*)'/);
  expect(riga, 'la riga d\'attesa dei collegamenti').not.toBeNull();
  expect(riga[1]).not.toMatch(/barra dei siti/i);
});
