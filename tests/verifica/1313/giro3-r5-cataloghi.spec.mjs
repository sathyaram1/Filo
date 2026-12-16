// #1313 giro 3 — l'esempio della richiesta («Installo ffmpeg… dal catalogo di Windows») e i cataloghi di .NET e PHP:
// un pacchetto noto vale costo 2.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) {
  require(`../../../src/shared/${f}`);
}
const C = globalThis.SN_CMD_CLASSIFY;
const lin = () => ({ cwd: '/home/anna/progetto', home: '/home/anna', win: false, shell: 'bash', esiste: () => null, arrivati: [], fidati: [] });
const win = () => ({ cwd: 'C:\\Users\\Anna', home: 'C:\\Users\\Anna', win: true, maiuscole: true, shell: 'powershell', esiste: () => null, arrivati: [], fidati: [] });

test('r5 winget install ffmpeg, dotnet add package e composer require di un pacchetto noto: costo 2', () => {
  const casi = [
    ['winget install ffmpeg', win()],
    ['dotnet add package Newtonsoft.Json', win()],
    ['composer require laravel/framework', lin()],
  ];
  const alti = [];
  for (const [cmd, ctx] of casi) {
    const d = C.costoDettaglio(cmd, ctx);
    if (d.costo !== 2) alti.push(`${cmd}: costo ${d.costo} («${d.motivo}»)`);
  }
  expect(alti).toEqual([]);
});
