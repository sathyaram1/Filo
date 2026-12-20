// Verifica #3346, giro 2, r5: la riga delle novità del pacchetto porta i numeri di tutte le segnalazioni unite.

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const testo = readFileSync(fileURLToPath(new URL('../../../src/shared/patchNotes.js', import.meta.url)), 'utf8');
const riga = testo.split('\n').find((r) => /segnalazione:\s*\[[^\]]*3346/.test(r)) || '';

test('r5 la riga del pacchetto porta 3341, 3343 e le unite di dentro', () => {
  const numeri = (riga.match(/segnalazione:\s*\[([^\]]*)\]/) || [, ''])[1].split(',').map((n) => n.trim());
  for (const n of ['3341', '3343', '1403', '2678', '2714', '2692']) expect(numeri).toContain(n);
});
