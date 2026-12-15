// Verifica #3043 giro 1, rilievo 2: le istruzioni superate escono dal ruolo del manutentore, non restano segnate come tali.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

test('r2 il ruolo del manutentore non elenca più il comando della transizione, superato dalla migrazione', () => {
  const ruolo = readFileSync(join(process.cwd(), 'routines', 'roles', 'manutentore.md'), 'utf8');
  expect(ruolo).not.toMatch(/manutentore -- transizione/);
  expect(ruolo).not.toMatch(/non serve più/);
});

test('r2 lo strumento del manutentore non gli chiede più di allungare l\'ordine fino a 2×N', () => {
  const strumento = readFileSync(join(process.cwd(), 'scripts', 'manutentore.mjs'), 'utf8');
  expect(strumento).not.toMatch(/ORDINE CORTO/);
  expect(strumento).not.toMatch(/ne bastano 2×N/);
});
