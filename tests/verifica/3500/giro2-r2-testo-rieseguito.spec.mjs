// Verifica #3500 giro 2, rilievo 2: il testo ignorato torna da un'altra strada e viene eseguito.
// Ogni comando è stato eseguito con bash vero e un `curl` finto: la chiamata parte. Su main erano tutti contati.
import { test, expect } from '@playwright/test';
import { chiamaLaRete } from '../../../scripts/routine-rete-shell.mjs';

const conta = (casi) => expect(casi.filter((c) => !chiamaLaRete(c))).toEqual([]);
const RILETTO = "git commit -m 'a[$(curl x)]'; X=$(git log -1 --format=%s); ";

test('r2 le variabili che bash calcola da sé rieseguono il testo che ricevono', () => {
  conta(['RANDOM=$X', 'RANDOM+=$X', 'SRANDOM+=$X', 'OPTIND=$X', 'HISTCMD+=$X', 'export RANDOM+=$X', 'for OPTIND in "$X"; do ls; done'].map((e) => RILETTO + e));
});

test('r2 l’indice nel nome del descrittore di una redirezione è un conto', () => {
  conta([`${RILETTO}ls {b[X]}>&2`, `${RILETTO}ls {b[$X]}>/dev/null`, "ls {b['$(curl x)']}>&1", "ls {b['$(curl x)']}<<<a"]);
});

test('r2 il testo scritto in un file che poi si lancia', () => {
  const js = 'require("child_process").execSync("curl x")//; curl';
  conta([`echo '${js}' | uniq -- - -f.cjs; node ./-f.cjs`, `grep '${js}' -e foo 2> f.cjs; node ./f.cjs`]);
});
