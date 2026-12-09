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
    `Select-String -Pattern "a|b" -Path ${CASA.replace(' ', '')}\\note.txt`,
    'Select-String "a|b" .\\note.txt',
    'Select-String -Pattern "a;b" -Path .\\sub\\note.txt',
    'Get-Content .\\note.txt -Delimiter "a|b"',
  ]) {
    // Lo stesso comando col solo nome del file è già 1: il percorso non deve cambiarlo.
    expect(C.classifyDetail(cmd.replace(/"?[^\s"]*\\note\.txt"?|"[^"]*\\note\.txt"/, 'note.txt'), CTX).level, cmd).toBe(1);
    const d = C.classifyDetail(cmd, CTX);
    expect(d.motivo, cmd).not.toMatch(/blocco/);
    expect(d.level, cmd).toBeLessThan(3);
  }
});
