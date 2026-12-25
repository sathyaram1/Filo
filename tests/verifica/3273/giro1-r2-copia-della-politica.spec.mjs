// Giro 1 (#3273): la copia della politica in radice racconta cosa succede ad accendere l'interruttore.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

test('r2 la copia della politica non dice che nessuna funzione predefinita si ferma: la corsia veloce si ferma', () => {
  const testo = readFileSync(fileURLToPath(new URL('../../../filo-model-policy-v1.5.md', import.meta.url)), 'utf8');
  expect(testo).toContain('pplx-decider non viene chiamato');
  expect(testo).not.toMatch(/Oggi non succede a nessuna di quelle predefinite/);
});
