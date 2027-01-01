// #2502.1 r3: una parte della suite fermata prima delle prove lascia un file vuoto, e la mappa la conta come arrivata.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const strumento = (...args) => execFileSync(process.execPath, [join(ROOT, 'scripts', 'mappa-prove.mjs'), ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

test('r3 la mappa dice che manca la parte che non ha registrato niente', () => {
  const dir = mkdtempSync(join(tmpdir(), 'filo-mappa-'));
  const copertura = join(dir, 'copertura');
  mkdirSync(copertura);
  const reg = (file) => [{ prova: 'tests/compattazione.spec.mjs', file: { [file]: [[0, 50]] } }];
  writeFileSync(join(copertura, 'copertura-parte-1.json'), JSON.stringify(reg('src/shared/filoContesto.js')));
  // Il passo della suite che unisce le registrazioni gira comunque, anche se la parte si è fermata all'installazione.
  strumento('unisci', '--registrazioni', join(dir, 'non-c-e'), '--out', join(copertura, 'copertura-parte-2.json'));
  strumento('costruisci', '--registrazioni', copertura, '--parti', '2', '--out', join(dir, 'mappa.json'));
  const { mancanze } = JSON.parse(readFileSync(join(dir, 'mappa.json'), 'utf8'));
  expect(mancanze.join(' ')).toContain('1 parti della suite su 2');
});
