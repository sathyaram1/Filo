// Verifica #2966 giro 1, rilievo 1: l'icona di Electron nella barra di Windows nasceva solo su un PC dove Filo era stato
// avviato dai sorgenti. Chi installa Filo non l'ha mai vista: la riga di novità non deve promettergli quella correzione.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r1 la riga di novità del logo non parla dell’icona di Electron che solo chi avvia dai sorgenti vedeva', () => {
  const testo = readFileSync(join(RADICE, 'src', 'shared', 'patchNotes.js'), 'utf8');
  const riga = testo.split('\n').find((l) => /segnalazione:\s*2966\b/.test(l));
  expect(riga, 'la riga di novità del logo c’è').toBeTruthy();
  expect(riga).not.toMatch(/Electron/i);
});
