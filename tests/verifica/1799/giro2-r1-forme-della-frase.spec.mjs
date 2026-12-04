// #1799 giro 2 — letture composte scritte in forme comuni che la regola sulle parti non riconosce ancora:
// il formato con -f, la variabile fra graffe dentro una frase, la lista vuota di partenza, una variabile riusata.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/cmdClassify.js');
const C = globalThis.SN_CMD_CLASSIFY;
const CTX = { win: true, maiuscole: true, home: 'C:\\Users\\Mario', cwd: 'C:\\Users\\Mario' };

test('r1 conteggi e elenchi fatti di sole letture partono come letture', () => {
  for (const cmd of [
    '"Trovati {0} file" -f (Get-ChildItem Downloads).Count',
    '"{0:N1} MB" -f ((Get-ChildItem Downloads | Measure-Object Length -Sum).Sum / 1MB)',
    '"Downloads","Documents" | ForEach-Object { "{0}: {1}" -f $_, (Get-ChildItem $_).Count }',
    'foreach ($d in "Downloads","Documents") { "${d}: $((Get-ChildItem $d).Count)" }',
    '$lista = @(); foreach ($d in "Downloads","Documents") { $lista += (Get-ChildItem $d).Count }; $lista',
    '$d = "Downloads"; Get-ChildItem $d; $d = "Documents"; Get-ChildItem $d',
  ]) {
    expect(C.classifyDetail(cmd, CTX), cmd).toEqual({ level: 1, motivo: '' });
  }
});

test('r1 le stesse forme con una parte che cancella chiedono ancora', () => {
  for (const cmd of [
    '"{0}" -f (Remove-Item x)',
    'foreach ($d in "a") { "${d}: $(Remove-Item $d)" }',
    '$lista = @(); foreach ($d in "a") { Remove-Item $d }',
  ]) {
    expect(C.classifyDetail(cmd, CTX).level, cmd).toBe(3);
  }
});
