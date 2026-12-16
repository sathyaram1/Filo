// Verifica #3247 giro 2, rilievo 1: un aspetta da solo viene preso per un ciclo quando il comando contiene la parola
// «for» (o while, until) fuori dagli apici, anche se nessun ciclo c'è.
import { test, expect } from '@playwright/test';
import { decidiAttesa } from '../../../scripts/lib/attesa-in-primo-piano.mjs';

const ASP = 'node "/tmp/filo-strumenti-1/scripts/routine-channel.mjs" aspetta abc';

test('r1 un aspetta da solo con la parola «for» in un echo non è un ciclo', () => {
  const e = decidiAttesa({ tool_name: 'Bash', tool_input: { command: `${ASP} || echo still waiting for specs` } });
  expect(e && e.hookSpecificOutput.permissionDecision).toBeFalsy();
});
