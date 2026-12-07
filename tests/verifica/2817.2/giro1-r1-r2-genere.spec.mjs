// #2817.2 giro 1 — testi fissi che danno ancora il maschile a chi usa Filo, fuori da ciò che la sentinella riconosce.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r1 nelle Novità nessuna frase dice «dopo essere passato» a chi legge', () => {
  const novita = readFileSync(join(ROOT, 'src', 'shared', 'patchNotes.js'), 'utf8');
  const trovate = [...novita.matchAll(/[^.'\n]*\bdopo essere passato\b[^.'\n]*/g)].map((m) => m[0].trim());
  expect(trovate).toEqual([]);
});

test('r2 la guida «Se Filo non si apre» per Linux non dà il maschile a chi la legge', () => {
  const guida = readFileSync(join(ROOT, 'build', 'Se-Filo-non-si-apre-Linux.txt'), 'utf8');
  expect(guida).not.toMatch(/\bti sei fatto\b/);
});
