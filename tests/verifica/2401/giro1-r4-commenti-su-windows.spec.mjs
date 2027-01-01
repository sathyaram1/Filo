// #2401 giro 1, r4: in PowerShell una riga di commento fra due letture fa chiedere la parola «conferma»; su Mac e Linux no.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/cmdClassify.js');
const C = globalThis.SN_CMD_CLASSIFY;
const PS = { cwd: 'C:\\Users\\u', home: 'C:\\Users\\u', win: true, maiuscole: true, shell: 'powershell' };

test('r4 — in PowerShell un commento non cambia quanto vale una lettura', () => {
  for (const riga of ['# elenco\nGet-ChildItem', 'Get-ChildItem\n# contenuto\nGet-Content a.txt', 'Get-ChildItem # elenco\nGet-Location']) {
    expect.soft(C.costoDettaglio(riga, PS).costo, riga).toBe(0);
  }
  for (const riga of ['# elenco\nRemove-Item a', 'Get-ChildItem <# a #>; Remove-Item a', "Get-Content a#b\nRemove-Item a", "echo '#'; Remove-Item a"]) {
    expect.soft(C.costoDettaglio(riga, PS).costo, riga).toBeGreaterThanOrEqual(3);
  }
});
