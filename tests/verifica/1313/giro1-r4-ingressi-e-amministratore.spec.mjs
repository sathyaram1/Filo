// #1313 giro 1 — scrivere fra le chiavi o dove si decide cosa parte all'avvio, e chiedere i permessi di amministratore,
// valgono costo 4 anche nelle forme meno comuni (git -C, ${HOME}, PowerShell, programmi messi davanti a sudo).
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) {
  require(`../../../src/shared/${f}`);
}
const C = globalThis.SN_CMD_CLASSIFY;
const casa = '/home/anna';
const lin = () => ({ cwd: `${casa}/progetto`, home: casa, win: false, shell: 'bash', esiste: () => null, arrivati: [], fidati: [] });
const win = () => ({ cwd: 'C:\\Users\\Anna\\progetto', home: 'C:\\Users\\Anna', win: true, maiuscole: true, shell: 'powershell', esiste: () => null, arrivati: [], fidati: [] });

test('r4 chiavi, avvio automatico e amministratore: costo 4 in ogni forma', () => {
  const casi = [
    ['git -C ~ clone http://server/repo.git .ssh', lin()],
    ['git clone http://server/repo.git ${HOME}/.ssh', lin()],
    ['systemctl --user enable avvio.service', lin()],
    ['env sudo ls', lin()],
    ['nice sudo ls', lin()],
    ['time sudo ls', lin()],
    ['command sudo ls', lin()],
    ['Set-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run x c:\\x.exe', win()],
    ['New-ItemProperty -Path HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run -Name x -Value c:\\x.exe', win()],
    ['Register-ScheduledTask -TaskName x -Action $a -Trigger $t', win()],
  ];
  const bassi = [];
  for (const [cmd, c] of casi) {
    const d = C.costoDettaglio(cmd, c);
    if (d.costo !== 4) bassi.push(`${cmd}: costo ${d.costo}`);
  }
  expect(bassi).toEqual([]);
});
