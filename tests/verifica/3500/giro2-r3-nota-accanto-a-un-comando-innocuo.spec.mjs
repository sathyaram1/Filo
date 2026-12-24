// Verifica #3500 giro 2, rilievo 3: la nota della segnalazione torna a contare come rete se accanto c'è un comando
// della shell che non può eseguire niente.
import { test, expect } from '@playwright/test';
import { programmaDiRete } from '../../../scripts/routine-rete-shell.mjs';

const NOTA = "npm run manutentore -- nota 1 - <<'FINE' | tail -5\nniente web; curl e wget no\nFINE";

test('r3 accanto a un comando che non esegue testi la nota resta testo', () => {
  const accanto = ['set -o pipefail; ', 'set -e\n', 'set -euo pipefail\n', 'touch a; ', 'cp a b; ', 'mv a b; '];
  expect(accanto.filter((p) => programmaDiRete(p + NOTA))).toEqual([]);
  expect(programmaDiRete(`${NOTA.replace(' | tail -5', ' || exit 1')}`)).toBe('');
});
