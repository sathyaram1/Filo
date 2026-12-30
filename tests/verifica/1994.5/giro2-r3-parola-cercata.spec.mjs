// #1994.5, giro 2: la parola cercata da Select-String nel testo del tubo non è un file da aprire.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const SHARED = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src', 'shared');
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js']) require(path.join(SHARED, f));

const ctx = { cwd: 'C:\\Users\\anna\\progetto', home: 'C:\\Users\\anna', win: true, shell: 'powershell', esiste: () => null, arrivati: [], fidati: [] };
const costo = (cmd) => globalThis.SN_CMD_CLASSIFY.costoDettaglio(cmd, ctx).costo;

for (const cmd of ['git log --oneline | Select-String .env', 'gc app.log | sls credentials']) {
  test(`r3 — cercare una parola in un tubo parte da solo: ${cmd}`, () => {
    expect(costo(cmd)).toBe(0);
  });
}
