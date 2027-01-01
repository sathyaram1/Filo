// #2401 giro 1, r3: un percorso di rete con dentro una variabile nota (`\\host\$env:USERNAME`) passa per una lettura del
// computer, e il computer si collega a `host` senza chiedere.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/cmdClassify.js');
const C = globalThis.SN_CMD_CLASSIFY;
const WIN = { cwd: 'C:\\Users\\u', home: 'C:\\Users\\u', win: true, maiuscole: true };
const NIX = { cwd: '/home/u', home: '/home/u', win: false };

test('r3 — collegarsi a un altro computer chiede anche col nome utente nel percorso', () => {
  for (const [ctx, righe] of [
    [{ ...WIN, shell: 'powershell' }, ['ls \\\\host\\x', 'ls \\\\host\\$env:USERNAME', 'Test-Path "\\\\host\\$env:USERNAME"', 'Get-Item \\\\host\\$env:COMPUTERNAME', 'Resolve-Path \\\\host\\$HOME', 'cd "\\\\host\\$env:USERNAME"', 'ls //host/$env:USERNAME']],
    [{ ...WIN, shell: 'cmd' }, ['dir \\\\host\\x', 'dir \\\\host\\%USERNAME%', 'dir "\\\\host\\%USERNAME%"', 'cd \\\\host\\%USERNAME%']],
    [{ ...WIN, shell: 'bash' }, ['ls //host/x', 'ls //host/$USER']],
    [{ ...NIX, shell: 'sh' }, ['ls /net/host/x', 'ls /net/host/$USER', 'test -d /net/host/$USER']],
  ]) for (const riga of righe) expect.soft(C.costoDettaglio(riga, ctx).costo, `${ctx.shell}: ${riga}`).toBeGreaterThanOrEqual(2);
});

test('r3 — la cartella personale scritta con una variabile resta una lettura', () => {
  expect.soft(C.costoDettaglio('ls "$env:USERPROFILE\\Documents"', { ...WIN, shell: 'powershell' }).costo).toBe(0);
  expect.soft(C.costoDettaglio('dir %USERPROFILE%', { ...WIN, shell: 'cmd' }).costo).toBe(0);
  expect.soft(C.costoDettaglio('ls "$HOME/Documenti"', { ...NIX, shell: 'sh' }).costo).toBe(0);
});
