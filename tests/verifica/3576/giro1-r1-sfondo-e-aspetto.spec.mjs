// Kotlin non gira in Playwright: si legge dai sorgenti quali posti della pagina di Filo hanno una voce.
import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const AREE = join(process.cwd(), 'android/app/src/main/kotlin/red/filo/app/aree');

test('r1 la pagina di Filo del telefono ha una voce per sfondo e aspetto', () => {
  const sorgenti = readdirSync(AREE, { recursive: true })
    .filter((nome) => String(nome).endsWith('.kt'))
    .map((nome) => readFileSync(join(AREE, String(nome)), 'utf8'));
  expect(sorgenti.length).toBeGreaterThan(10);
  expect(sorgenti.some((s) => /Posto\.CANCELLA_TUTTO\b/.test(s))).toBe(true);
  expect(sorgenti.filter((s) => /Posto\.ASPETTO\b/.test(s)).length, 'aree che mettono una voce in «sfondo e aspetto»').toBeGreaterThan(0);
});
