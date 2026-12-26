// Verifica #3461, giro 4: una meta con molti asterischi tiene fermo il giudizio, che gira prima di chiedere all'utente.
// Con 16 asterischi sono secondi, con 22 più di due minuti; su main la stessa riga è immediata.
import { test, expect } from '@playwright/test';
import { linux, windows, costo } from './banco.mjs';

const stelle = '*'.repeat(16);

test('r2 una copia con una fila di asterischi nella meta si giudica in fretta', () => {
  const lente = [[`cp a.txt ~/${stelle}x`, windows('powershell')], [`cp .${stelle}x ~`, linux()]].filter(([c, ctx]) => {
    const da = performance.now();
    costo(c, ctx);
    return performance.now() - da > 700;
  }).map(([c]) => c);
  expect(lente).toEqual([]);
});
