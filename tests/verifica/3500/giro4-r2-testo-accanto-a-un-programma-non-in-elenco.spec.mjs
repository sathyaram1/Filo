// Verifica #3500 giro 4, rilievo 2 (il 3 dei giri 2 e 3): un vicino che non riceve quel testo, o che non può eseguirlo,
// fa contare come rete la nota o il motivo di una ricerca.
import { test, expect } from '@playwright/test';
import { programmaDiRete } from '../../../scripts/routine-rete-shell.mjs';

const NOTA = "npm run manutentore -- nota 1 - <<'FINE'\nniente web; curl e wget no\nFINE";

test('r2 il motivo di una ricerca e la nota restano testo accanto a un comando comune', () => {
  const casi = [
    'grep -nE "wget|curl" a.mjs | awk \'{print $1}\'',
    'git ls-files | while read -r f; do grep -c "wget|curl" "$f"; done',
    'grep -nE "wget|curl" a.mjs; node --check a.mjs',
    `set -o pipefail; ${NOTA}`,
    `${NOTA}\nexit 0`,
  ];
  expect(casi.filter((c) => programmaDiRete(c))).toEqual([]);
});
