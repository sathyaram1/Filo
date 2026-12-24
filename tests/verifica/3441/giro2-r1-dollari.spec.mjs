// Giro 2, rilievo 1: i dollari della tabella dei tagli usano il prezzo di lettura della cache di Opus 5.6 (0,20 $ per milione).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const LETTURA = 0.2;

test('r1 il risparmio per mille turni è al prezzo di lettura della cache di Opus 5.6', async () => {
  const t = readFileSync('patterns/la-prima-richiesta-si-misura-strumento-per-strumento.md', 'utf8');
  const righe = [...t.matchAll(/^\| ([^|]+) \| ([\d.]+) \| ([\d,]+) \$ \|/gm)]
    .map((m) => ({ taglio: m[1], token: Number(m[2].replace('.', '')), dollari: Number(m[3].replace(',', '.')) }));
  expect(righe.length).toBeGreaterThanOrEqual(3);
  for (const r of righe) expect(Math.abs(r.dollari - (r.token * LETTURA) / 1000), r.taglio).toBeLessThan(0.011);
});
