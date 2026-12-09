// #2986 giro 2 — in PowerShell una lettura con un percorso di Windows (barra rovesciata) e un separatore fra virgolette
// deve valere come la stessa lettura senza percorso: il separatore è un dato, e non c'è nessun blocco.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/cmdClassify.js');
const C = globalThis.SN_CMD_CLASSIFY;
const CASA = 'C:\\Users\\agenti AI';
const CTX = { shell: 'powershell', win: true, maiuscole: true, home: CASA, cwd: CASA };

test('r1 Select-String e Get-Content con «a|b» su un file della cartella personale scritto col percorso partono da soli', () => {
  for (const cmd of [
    `Select-String -Pattern "alfa|beta" "${CASA}\\note.txt"`,
    `Select-String -Pattern "a|b" -Path "${CASA}\\Documenti\\note.txt"`,
    'Select-String "a|b" .\\note.txt',
    'Select-String -Pattern "a;b" -Path .\\sub\\note.txt',
    'Get-Content .\\note.txt -Delimiter "a|b"',
  ]) {
    expect(C.classifyDetail(cmd, CTX), cmd).toEqual({ level: 1, motivo: '' });
  }
});
