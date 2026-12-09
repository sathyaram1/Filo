// #1317 giro 2: un file di codice non supera le mille righe; la lettura dei documenti le ha passate con questo lavoro.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

test('r4 la lettura dei documenti sta sotto le mille righe', () => {
  const f = fileURLToPath(new URL('../../../src/main/services/documentRead.js', import.meta.url));
  const righe = readFileSync(f, 'utf8').split('\n').length - 1;
  expect(righe).toBeLessThanOrEqual(1000);
});
