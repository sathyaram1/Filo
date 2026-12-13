// Verifica #3173 giro 1, rilievo 2: il ruolo del controllo di sicurezza non si contraddice su ciò che un gesto copre.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const RADICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ruolo = () => readFileSync(path.join(RADICE, 'routines', 'roles', 'secaudit.md'), 'utf8');

test('r2 con soloFile i rilievi sui file rimasti identici non vengono detti «mai coperti» da un gesto', () => {
  const t = ruolo();
  expect(t).toContain('soloFile');
  expect(t, 'la classe «rilievo» dice ancora che nessun gesto la copre mai').not.toMatch(/mai coperto da un gesto dato prima\)/);
});

test('r2 il commit di soloFile può essere un controllo passato, non solo un salto dell’owner', () => {
  const t = ruolo();
  const da = t.indexOf('`soloFile`');
  const par = t.slice(da, t.indexOf('\n1. ', da));
  expect(da).toBeGreaterThan(-1);
  expect(par, 'dice solo «il commit su cui l’owner aveva saltato il controllo»').toMatch(/controllo passato|passato il controllo|controllo è passato/);
});
