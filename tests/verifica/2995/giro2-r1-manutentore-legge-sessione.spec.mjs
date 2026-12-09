// Verifica #2995 giro 2, rilievo 1: davanti a una sessione «mai_arrivata» della nata morta il manutentore sa che l'id
// registrato gli basta per leggere lo stato vero della sessione con i suoi strumenti delle sessioni (get_session).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r1 il ruolo del manutentore dice di leggere con l\'id lo stato della sessione nata morta prima di giudicarla', () => {
  const ruolo = readFileSync(join(APP_ROOT, 'routines', 'roles', 'manutentore.md'), 'utf8');
  const i = ruolo.indexOf('mai_arrivata');
  expect(i, 'il ruolo descrive lo stato «mai_arrivata» della nata morta').toBeGreaterThan(-1);
  const intorno = ruolo.slice(Math.max(0, i - 1500), i + 1500);
  expect(intorno, 'accanto a «mai_arrivata» manca come leggere lo stato vero della sessione dal suo id').toMatch(/get_session/);
});
