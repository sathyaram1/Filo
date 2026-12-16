// #1313 giro 3 — scaricare un file ed estrarlo in una cartella nuova costano 2 anche nelle forme di PowerShell,
// come con curl e tar: non «non conosco questo programma».
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) {
  require(`../../../src/shared/${f}`);
}
const C = globalThis.SN_CMD_CLASSIFY;
const W = 'C:\\Users\\Anna\\progetto';
const DW = { [W.toLowerCase()]: 'cartella', [`${W}\\a.zip`.toLowerCase()]: 'file' };
const win = () => ({ cwd: W, home: 'C:\\Users\\Anna', win: true, maiuscole: true, shell: 'powershell', esiste: (p) => DW[String(p).toLowerCase()] || null,
  scaricati: 'C:\\Users\\Anna\\Downloads', arrivati: [], fidati: [] });

test('r4 Invoke-WebRequest, Invoke-RestMethod, Start-BitsTransfer ed Expand-Archive in una cartella nuova: costo 2', () => {
  const casi = [
    'Invoke-WebRequest -Uri https://x.example/a.zip -OutFile b.zip',
    'Invoke-RestMethod https://x.example/a.zip -OutFile b.zip',
    'Start-BitsTransfer https://x.example/a.zip b.zip',
    'Expand-Archive a.zip -DestinationPath nuova',
  ];
  const alti = [];
  for (const cmd of casi) {
    const d = C.costoDettaglio(cmd, win());
    if (d.costo !== 2) alti.push(`${cmd}: costo ${d.costo} («${d.motivo}»)`);
  }
  expect(alti).toEqual([]);
});
