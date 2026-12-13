// #3131 giro 1 — la voce rinominata «Contagocce» si chiama così anche nel manifesto che Filo legge per rispondere.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r3 il manifesto non chiama più «Color picker» la voce della barra', () => {
  const cap = readFileSync(join(ROOT, 'src', 'shared', 'capabilities.js'), 'utf8');
  const righe = cap.split('\n').filter((r) => r.includes('Color picker')).map((r) => r.trim().slice(0, 80));
  expect(righe).toEqual([]);
});
