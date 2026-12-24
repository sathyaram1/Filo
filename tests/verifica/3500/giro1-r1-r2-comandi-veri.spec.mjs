// Verifica #3500, giro 1: comandi che chiamano davvero la rete (provati con un bash vero e un curl finto), contati su
// main e non più sul ramo. Ognuno deve restare contato.
import { test, expect } from '@playwright/test';
import { chiamaLaRete } from '../../../scripts/session-report.mjs';

const nonContati = (comandi) => comandi.filter((c) => !chiamaLaRete(c));

test('r1 una sostituzione spezzata da barra rovescia e a capo resta un comando', () => {
  expect(nonContati([
    'npm run manutentore -- nota 1 "a $\\\n(curl x)"',
    'npm run manutentore -- nota 1 - <<F\na $\\\n(curl x)\nF',
    'grep "$\\\n(curl x)" f',
    'git log --grep "$\\\n(curl x)"',
  ])).toEqual([]);
});

test('r2 il testo che un altro comando esegue resta contato', () => {
  expect(nonContati([
    'npm run env -- bash -c "true; curl x"',
    "npm run env -- sh -s <<'F'\ncurl x\nF",
    "perl -I a.pl -e 'system(\"curl x\")'",
    "git commit -q -m 'x; curl y'; git log -1 --format=%B | awk '{system($0)}'",
    "mkdir 'x; curl y'; ls | awk '{system($0)}'",
    "grep -h 'a; curl y' f | rbash",
    "echo x | grep -H --label='x; curl y;' x | rbash",
    "printf \"$(echo -v)\" 'a[$(curl x)]' z",
    "sleep 0 & wait -n -p 'a[$(curl x)]'",
    "echo 'a[$(curl x)]'; echo $((_+1))",
  ])).toEqual([]);
});
