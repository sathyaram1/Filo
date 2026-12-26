// Verifica #3500 giro 5, rilievo 2: `$$` è il numero del processo, un segno solo; il conto legge il secondo dollaro come
// l'inizio di `$'…'` o di `$(…)` e copre i comandi dopo. Corsi con bash 5.2 e un curl finto, lo chiamano.
import { test, expect } from '@playwright/test';
import { chiamaLaRete } from '../../../scripts/routine-rete-shell.mjs';

test('r2 dopo il doppio dollaro le virgolette e le parentesi si leggono come fa bash', () => {
  const casi = [
    "echo $$'a\\'; curl x; echo 'b\\'",
    "cat \"$$(cat <<'F'\nx\n )\"\ncurl x\ncat \"$(cat <<'F'\ny\nF\n)\"",
  ];
  expect(casi.filter((c) => !chiamaLaRete(c))).toEqual([]);
  expect(chiamaLaRete("grep 'x; curl y' f; echo $$")).toBe(false);
});
