// #1316 giro 1 — PowerShell riporta la posizione nei suoi nomi anche dentro un suo disco (New-PSDrive «Ufficio:»
// verso la cartella dell'ufficio), che il comando dopo, una PowerShell nuova, non ha. Si simula la risposta di
// PowerShell: la cartella vera è quella del disco (ProviderPath), il nome è solo suo (Path).
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const T = require('../../../src/main/services/terminal.js');
const Shell = require('../../../src/main/services/shell.js');

// Quello che la riga del segno stamperebbe con la posizione dentro «Ufficio:», che porta a `vera`.
function stampaDiPowerShell(righe, segno, vera) {
  const riga = righe.split('\n').find((r) => r.includes(segno)) || '';
  const dopo = riga.slice(riga.indexOf(segno) + segno.length + 1);
  const cartella = dopo.slice(dopo.lastIndexOf('Get-Location') - 20);
  const vale = /ProviderPath|Convert-Path/i.test(cartella) ? vera : 'Ufficio:\\';
  return `uscita\n${segno}:0:${vale}\n`;
}

test('r2 dopo un cd nel disco di PowerShell che porta all\'ufficio, il comando dopo riparte da lì', () => {
  const dir = cartellaTemporanea('filo-psdrive-');
  try {
    const segno = T.nuovoMarcatore();
    const righe = T.righePowerShell('New-PSDrive -Name Ufficio -PSProvider FileSystem -Root \\\\srv\\x | Out-Null; Set-Location Ufficio:', segno);
    const { cwd } = T.extractCwdMark(stampaDiPowerShell(righe, segno, dir), segno);
    expect(Shell.cartellaPerComando(cwd)).toEqual({ cwd: dir, persa: false });
  } finally { togliCartella(dir); }
});
