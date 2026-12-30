// #1994.5, giro 2: un tubo con `ForEach-Object { $_.Name }` chiede solo perché prima c'è un `cd`.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const SHARED = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src', 'shared');
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js']) require(path.join(SHARED, f));

const ctx = { cwd: 'C:\\Users\\anna\\progetto', home: 'C:\\Users\\anna', win: true, shell: 'powershell', esiste: () => null, arrivati: [], fidati: [] };
const costo = (cmd) => globalThis.SN_CMD_CLASSIFY.costoDettaglio(cmd, ctx).costo;

for (const tubo of ['gci | ForEach-Object { $_.Name }', "gci | where { $_.Name -like '*.js' } | % { $_.Name }"]) {
  test(`r2 — dopo un cd la stessa lettura parte da sola: ${tubo}`, () => {
    expect(costo(tubo)).toBe(0);
    expect(costo(`cd C:\\Users\\anna\\progetto; ${tubo}`)).toBe(0);
  });
}
