// Verifica #2555.3 giro 1, rilievo 1: «un disegno, un'icona» (le voci uguali raccolte sotto un'icona sola, le altre nel
// suo menu) è una regola del tasto destro delle pagine; il menu della finestra non ne deve tenere una copia sua.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r1 il menu della finestra non raccoglie le varianti con una regola sua', () => {
  const finestra = readFileSync(join(ROOT, 'src', 'main', 'popup-menu.js'), 'utf8');
  // Oggi: una mappa «disegno → prima voce» e un gruppo di varianti costruiti qui, accanto a quelli per verbo delle pagine.
  expect(finestra).not.toMatch(/function unDisegnoUnIcona\s*\(/);
  expect(finestra).not.toMatch(/primo\.has\(icona\)/);
});
