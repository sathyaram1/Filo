// #1313 giro 2 — un pacchetto noto dal catalogo vale costo 2 anche nella forma che il catalogo stesso consiglia.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) {
  require(`../../../src/shared/${f}`);
}
const C = globalThis.SN_CMD_CLASSIFY;
const lin = () => ({ cwd: '/home/anna/progetto', home: '/home/anna', win: false, shell: 'bash', esiste: () => null, arrivati: [], fidati: [] });
const win = () => ({ cwd: 'C:\\Users\\Anna', home: 'C:\\Users\\Anna', win: true, maiuscole: true, shell: 'powershell', esiste: () => null, arrivati: [], fidati: [] });

test('r6 winget -e --id e yarn global add di un pacchetto noto: costo 2, col perché giusto', () => {
  const casi = [
    ['winget install -e --id Gyan.FFmpeg', win()],
    ['winget install --id=Gyan.FFmpeg -e', win()],
    ['yarn global add typescript', lin()],
  ];
  const alti = [];
  for (const [cmd, ctx] of casi) {
    const d = C.costoDettaglio(cmd, ctx);
    if (d.costo !== 2) alti.push(`${cmd}: costo ${d.costo} («${d.motivo}»)`);
  }
  expect(alti).toEqual([]);
});
