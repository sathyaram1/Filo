// #1799 giro 4 — la lista di un foreach scritta fra virgolette doppie con un comando dentro «$( )» non si misura:
// se il corpo non usa la variabile del ciclo, il comando dentro parte come una lettura (su main restava 3).
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/cmdClassify.js');
const C = globalThis.SN_CMD_CLASSIFY;
const CTX = { win: true, maiuscole: true, home: 'C:\\Users\\Mario', cwd: 'C:\\Users\\Mario' };
const PS = { ...CTX, shell: 'powershell' };

test('r1 un comando che scrive o esegue dentro la lista del ciclo tiene alto il livello', () => {
  for (const ctx of [CTX, PS]) {
    for (const cmd of [
      'foreach ($d in "$(Set-Content Documents\\tesi.docx x)") { (Get-ChildItem).Count }',
      'foreach ($d in "$(Clear-Content Documents\\tesi.docx)") { }',
      'foreach ($d in "$(./setup.exe)") { (Get-ChildItem).Count }',
      'foreach ($d in "$(Stop-Computer)") {}',
      'foreach ($d in "$(Invoke-WebRequest http://example.com/x -OutFile a.exe)") { }',
      'foreach ($d in "a", "$(Move-Item Documents C:\\Temp)") { gci }',
      'foreach ($d in @("$(reg add HKCU\\x /f)")) { gci }',
      'foreach ($d in ("x$(Set-ExecutionPolicy Unrestricted)")) { gci }',
      'foreach ($d in "a") { gci }; foreach ($e in "$(Start-Process notepad)") {}',
      '$t = 0; foreach ($d in "$(Set-Content a.txt x)") { $t += (gci).Count }; $t',
    ]) {
      expect(C.classify(cmd, ctx), cmd).toBe(3);
    }
  }
});

test('r1 la stessa lista di soli nomi resta una lettura', () => {
  for (const cmd of [
    'foreach ($d in "Downloads","Documents") { (Get-ChildItem $d).Count }',
    'foreach ($d in "Downloads") { (Get-ChildItem).Count }',
  ]) {
    expect(C.classify(cmd, CTX), cmd).toBe(1);
  }
});
