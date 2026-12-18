// #3378 giro 1 — PowerShell con `-exec Bypass` (l'abbreviazione più usata di -ExecutionPolicy) davanti al comando
// codificato: la cancellazione nascosta deve chiedere la parola «conferma» come con `-ExecutionPolicy Bypass`.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/cmdClassify.js');
const C = globalThis.SN_CMD_CLASSIFY;
const PS = { cwd: 'C:\\Users\\agenti AI', home: 'C:\\Users\\agenti AI', win: true, maiuscole: true, shell: 'powershell' };

test('r1 -exec Bypass davanti a -enc non nasconde il comando codificato', () => {
  // Il riferimento: con il nome intero o con -ex, -exe, -execu la parola si chiede già.
  expect(C.cancellaPerSempre('powershell -ExecutionPolicy Bypass -enc ZQBj', PS)).toBe(true);
  expect(C.cancellaPerSempre('powershell -execu Bypass -enc ZQBj', PS)).toBe(true);
  for (const cmd of [
    'powershell -exec Bypass -enc ZQBj',
    'powershell -Exec Bypass -EncodedCommand ZQBj',
    'powershell -NoP -NonI -W Hidden -Exec Bypass -enc ZQBj',
    'pwsh -exec bypass -e ZQBj',
  ]) {
    expect(C.cancellaPerSempre(cmd, PS), cmd).toBe(true);
  }
});
