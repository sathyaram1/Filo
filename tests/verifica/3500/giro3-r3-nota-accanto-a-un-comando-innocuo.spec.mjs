// Verifica #3500 giro 3, rilievo 3 (era il 3 del giro 2): la nota della segnalazione conta come rete se accanto c'è un
// comando della shell che non può eseguire niente.
import { test, expect } from '@playwright/test';
import { programmaDiRete } from '../../../scripts/routine-rete-shell.mjs';

const NOTA = "npm run manutentore -- nota 1 - <<'FINE' | tail -5\nniente web; curl e wget no\nFINE";

test('r3 accanto a un comando che non esegue testi la nota resta testo', () => {
  const prima = ['set -o pipefail; ', 'set -e\n', 'set -euo pipefail\n', 'touch a; ', 'cp a b; ', 'mv a b; '];
  const dopo = ['\nexit 0', '\nseq 3'];
  expect([...prima.map((p) => p + NOTA), ...dopo.map((d) => NOTA + d), NOTA.replace(' | tail -5', ' || exit 1')].filter((c) => programmaDiRete(c))).toEqual([]);
});
