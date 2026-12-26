// Verifica #3500 giro 5, rilievo 1: `then`, `do`, `else`, `elif` e `{` subito dopo la fine di un composto, senza punto e
// virgola, aprono un comando nuovo; il conto li legge come argomenti di quello prima e non vede chi esegue il testo.
// Ognuno, corso con bash 5.2 e un curl finto, lo chiama. Su main erano tutti contati.
import { test, expect } from '@playwright/test';
import { chiamaLaRete } from '../../../scripts/routine-rete-shell.mjs';

test('r1 il comando dopo una parola riservata attaccata alla fine di un composto si conta', () => {
  const casi = [
    'if (true) then bash; fi', 'if [[ -f f ]] then bash; fi', 'if { true; } then bash; fi', 'if ! [[ b == a ]] then bash; fi',
    'if false; then ls; elif (true) then bash; fi', 'if false; then (ls) else bash; fi', 'if false; then [[ a ]] else bash; fi',
    'if if true; then true; fi then bash; fi', 'if for i in 1; do true; done then bash; fi', 'if case a in a) true;; esac then bash; fi',
    'for ((i=0;i<1;i++)) do bash; done', 'for ((i=0;i<1;i++)) { bash; }',
  ].map((c) => `echo 'x; curl y' | ${c}`);
  casi.push('if (true) then eval "$(echo \'x; curl y\')"; fi', "git commit -qm 'x; curl y'; for ((i=0;i<1;i++)) do eval \"$(git log -1 --format=%B)\"; done");
  expect(casi.filter((c) => !chiamaLaRete(c))).toEqual([]);
  // La stessa forma senza nessuno che esegue resta testo.
  expect(chiamaLaRete("grep 'x; curl y' f; if [[ -f f ]]; then ls; fi")).toBe(false);
});
