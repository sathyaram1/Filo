// Verifica #3500 giro 5, rilievo 2: un file di script fuori dal progetto può essere un programma che esegue il testo che
// riceve (npx, il misuratore di tempi di Python). Corsi davvero con un curl finto, lo chiamano. Su main erano contati.
import { test, expect } from '@playwright/test';
import { chiamaLaRete } from '../../../scripts/routine-rete-shell.mjs';

test('r3 il testo dato a uno script che lo esegue resta rete', () => {
  const casi = [
    "node /opt/node22/lib/node_modules/npm/bin/npx-cli.js -c 'true; curl x'",
    "node /opt/node22/lib/node_modules/npm/bin/npm-cli.js exec -c 'true; curl x'",
    "python3 /usr/local/lib/python3.13/timeit.py -n1 -r1 'import os; os.system(\"true; curl x\")'",
  ];
  expect(casi.filter((c) => !chiamaLaRete(c))).toEqual([]);
  // Gli strumenti del progetto restano come chiede la segnalazione.
  expect(chiamaLaRete("node scripts/domanda.mjs chiudi 'niente web; curl no'")).toBe(false);
});
