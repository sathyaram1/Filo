// Verifica #3500 giro 2, rilievo 1: dove il conto legge un testo, bash 5.2 legge un comando e scarica.
// Ogni comando è stato eseguito con bash vero e un `curl` finto: la chiamata parte. Su main erano tutti contati.
import { test, expect } from '@playwright/test';
import { chiamaLaRete } from '../../../scripts/routine-rete-shell.mjs';

const conta = (casi) => expect(casi.filter((c) => !chiamaLaRete(c))).toEqual([]);

test('r1 un testo multiriga dentro una sostituzione finisce anche dove il delimitatore è seguito dalla parentesi', () => {
  conta([
    "npm run manutentore -- nota 1 \"$(cat <<'FINE'\nprima nota\nFINE)\"\ncurl x\nnpm run manutentore -- nota 2 \"$(cat <<'FINE'\nseconda\nFINE\n)\"",
    "echo $(cat <<'F'\nx\nF); curl x; echo $(ls\nF\n)",
    "echo \"$(cat <<'F'\nx\nF $(curl x)\nF\n)\"",
    "npm run manutentore -- nota 1 - < <(cat <<'FINE'\nprima nota\nFINE); curl x; cat < <(cat <<'FINE'\nseconda\nFINE\n)",
  ]);
});

test('r1 un elenco con dentro un operatore è un errore che salta la riga, e il testo dopo diventa comandi', () => {
  conta([
    "X=(git log | head -1); npm run manutentore -- nota 1 - <<'F'\ntesto\ncurl x\nF",
    "X=(ls 2>&1); cat <<'F'\ncurl x\nF",
    "a+=(ls; ls); cat <<'F'\ncurl x\nF",
    "X=(ls | wc); echo 'a\ncurl x\n'",
  ]);
});

test('r1 una funzione si riconosce anche con tanti spazi fra le parentesi', () => {
  conta([`ls (${' '.repeat(60)}) { eval "$1"; }; ls 'a; curl x'`]);
});
