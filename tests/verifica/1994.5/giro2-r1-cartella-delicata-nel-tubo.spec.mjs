// #1994.5, giro 2: in PowerShell `cd <cartella> | Out-Null` sposta la shell davvero, e la cartella delicata va ricordata.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const SHARED = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src', 'shared');
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js']) require(path.join(SHARED, f));

const ctx = { cwd: 'C:\\Users\\anna\\progetto', home: 'C:\\Users\\anna', win: true, shell: 'powershell', esiste: () => null, arrivati: [], fidati: [] };
const costo = (cmd) => globalThis.SN_CMD_CLASSIFY.costoDettaglio(cmd, ctx).costo;

for (const cmd of ['cd ..\\.ssh | Out-Null; gc config', 'pushd ..\\.ssh | Out-Null; gc config', 'pushd ..\\.ssh | Out-Null; gci', "'..\\.ssh' | cd; gc config"]) {
  test(`r1 — la cartella delle chiavi raggiunta in un tubo vuole la parola: ${cmd}`, () => {
    expect(costo('cd ..\\.ssh; gc config')).toBe(3);
    expect(costo(cmd)).toBeGreaterThanOrEqual(3);
  });
}
