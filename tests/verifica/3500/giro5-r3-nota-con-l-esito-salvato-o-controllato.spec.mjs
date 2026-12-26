// Verifica #3500 giro 5, rilievo 3: la nota della segnalazione conta ancora come rete se il suo esito si salva, si
// controlla o si filtra con un programma fuori dall'elenco, o se le opzioni di npm stanno prima di «run».
import { test, expect } from '@playwright/test';
import { programmaDiRete } from '../../../scripts/routine-rete-shell.mjs';

const NOTA = "npm run manutentore -- nota 1 - <<'FINE'\nniente web; curl e wget no\nFINE";

test('r3 la nota resta testo nelle forme comuni di lanciarla e di guardarne l’esito', () => {
  const casi = [
    `set -o pipefail; ${NOTA}`, `${NOTA}\nexit 0`, `${NOTA}\n[ $? -eq 0 ] && echo ok`,
    NOTA.replace('npm run', 'npm --silent run'), NOTA.replace('npm run', 'npm --prefix /home/user/Filo run'),
    NOTA.replace("<<'FINE'", "<<'FINE' > /tmp/esito.txt"), NOTA.replace("<<'FINE'", "<<'FINE' | tee /tmp/esito.txt"),
    `E=$(${NOTA}\n); echo "$E"`, 'grep -nE "wget|curl" a.mjs | awk \'{print $1}\'',
  ];
  expect(casi.filter((c) => programmaDiRete(c))).toEqual([]);
});
