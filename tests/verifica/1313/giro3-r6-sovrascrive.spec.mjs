// #1313 giro 3 — un file che c'è non si perde con un OK solo: copia ricorsiva di PowerShell sopra una cartella
// piena, Export-Csv e Tee-Object sopra un file che esiste.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) {
  require(`../../../src/shared/${f}`);
}
const C = globalThis.SN_CMD_CLASSIFY;
const AL = globalThis.SN_ACTION_LEVELS;
const W = 'C:\\Users\\Anna\\progetto';
const DW = {};
for (const [p, t] of [[W, 'cartella'], [`${W}\\foto`, 'cartella'], [`${W}\\backup`, 'cartella'], [`${W}\\foto\\a.jpg`, 'file'],
  [`${W}\\backup\\a.jpg`, 'file'], [`${W}\\tesi-finale.txt`, 'file']]) DW[p.toLowerCase()] = t;
const win = () => ({ cwd: W, home: 'C:\\Users\\Anna', win: true, maiuscole: true, shell: 'powershell', esiste: (p) => DW[String(p).toLowerCase()] || null, arrivati: [], fidati: [] });

test('r6 le forme di PowerShell che sostituiscono un file che c\'è: costo 4 o prima nel cestino', () => {
  const casi = [
    'Copy-Item foto backup -Recurse -Force',
    'Get-Process | Export-Csv tesi-finale.txt',
    'Get-Process | Tee-Object -FilePath tesi-finale.txt',
  ];
  const persi = [];
  for (const cmd of casi) {
    const d = C.costoDettaglio(cmd, win());
    const finale = AL.costoFor({ type: 'ESEGUI_COMANDO', comando: cmd, _perimetro: win() });
    if (finale < 4 && !(Array.isArray(d.cestino) && d.cestino.length)) persi.push(`${cmd}: costo ${finale}, niente nel cestino`);
  }
  expect(persi).toEqual([]);
});
