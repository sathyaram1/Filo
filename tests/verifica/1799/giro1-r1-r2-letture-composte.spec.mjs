// #1799 giro 1 — letture composte di PowerShell: varianti naturali che chiedono ancora (r1), e una catena di
// variabili che raddoppiano che blocca e poi fa cadere il processo che classifica (r2).
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/cmdClassify.js');
const C = globalThis.SN_CMD_CLASSIFY;
const CTX = { cwd: 'C:\\Users\\Mario', home: 'C:\\Users\\Mario', win: true, maiuscole: true, reti: [], shell: 'powershell' };

test('r1 le varianti naturali delle letture composte partono come letture', () => {
  for (const cmd of [
    'foreach ($d in @("Downloads","Documents")) { (Get-ChildItem $d).Count }',
    '@("Downloads","Documents") | ForEach-Object { (Get-ChildItem $_).Count }',
    '$cartelle = "Downloads","Documents"; foreach ($d in $cartelle) { (Get-ChildItem $d).Count }',
    '$files = Get-ChildItem Downloads; $files | Measure-Object',
    '$n = (Get-ChildItem Downloads).Count; $n | Write-Output',
    '$files = Get-ChildItem Downloads\n$files | Sort-Object Length | Select-Object -First 3',
    '$tot = 0; foreach ($d in "Downloads","Documents") { $tot += (Get-ChildItem $d).Count }; $tot',
    '"Downloads","Documents" | ForEach-Object -Process { (Get-ChildItem $_).Count }',
    'try { Get-ChildItem x } catch { "errore" }',
  ]) {
    expect(C.classifyDetail(cmd, CTX).level, cmd).toBe(1);
  }
});

test('r2 una catena di variabili che raddoppiano si classifica in fretta', () => {
  const n = 23;
  const cmd = '$a0 = "x"; '
    + Array.from({ length: n }, (_, i) => `$a${i + 1} = "$a${i}$a${i}"`).join('; ')
    + `; Write-Output $a${n}`;
  const t0 = Date.now();
  C.classifyDetail(cmd, CTX);
  expect(Date.now() - t0, `${cmd.length} caratteri`).toBeLessThan(500);
});
