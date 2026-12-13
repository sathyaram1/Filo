// #3168 giro 1: quando il clone del server non si prepara, il passo che manca deve arrivare all'owner, non restare
// nell'uscita dello strumento mentre il manutentore decide alla cieca.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r1 il ruolo dice di portare all\'owner, in un «da fare», l\'aggancio di filo-security che manca', () => {
  const ruolo = readFileSync(join(radice, 'routines', 'roles', 'manutentore.md'), 'utf8').replace(/\s+/g, ' ');
  const i = ruolo.indexOf('leggono anche i rami di filo-security');
  expect(i, 'il paragrafo sui rami del server').toBeGreaterThan(-1);
  const paragrafo = ruolo.slice(i, i + 900);
  expect(paragrafo).toMatch(/da fare/);
});
