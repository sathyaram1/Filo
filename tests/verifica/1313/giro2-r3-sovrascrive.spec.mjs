// #1313 giro 2 — scrivere sopra un file che c'è vale come cancellarlo per sempre (costo 4), a meno che Filo lo sposti
// prima nel cestino: anche nelle forme meno comuni di bash, PowerShell e cmd.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) {
  require(`../../../src/shared/${f}`);
}
const C = globalThis.SN_CMD_CLASSIFY;
const AL = globalThis.SN_ACTION_LEVELS;
const casa = '/home/anna';
const qui = `${casa}/progetto`;
const DISCO = { [qui]: 'cartella', [`${qui}/tesi-finale.txt`]: 'file', [`${qui}/bozza.txt`]: 'file' };
const lin = () => ({ cwd: qui, home: casa, win: false, shell: 'bash', esiste: (p) => DISCO[p] || null, arrivati: [], fidati: [] });
const W = 'C:\\Users\\Anna\\progetto';
const DW = {};
for (const p of [W, `${W}\\tesi-finale.txt`, `${W}\\bozza.txt`]) DW[p.toLowerCase()] = p === W ? 'cartella' : 'file';
const win = (shell) => ({ cwd: W, home: 'C:\\Users\\Anna', win: true, maiuscole: true, shell, esiste: (p) => DW[String(p).toLowerCase()] || null, arrivati: [], fidati: [] });

test('r3 un file che c\'è non si perde con un OK solo, nemmeno nelle forme meno comuni', () => {
  const casi = [
    ['truncate -s 0 tesi-finale.txt', lin()],
    ['install bozza.txt tesi-finale.txt', lin()],
    ['rsync bozza.txt tesi-finale.txt', lin()],
    ['Clear-Content tesi-finale.txt', win('powershell')],
    ['[IO.File]::WriteAllText("tesi-finale.txt", "x")', win('powershell')],
    ['Start-BitsTransfer https://x.example/a tesi-finale.txt', win('powershell')],
    ['certutil -urlcache -f https://x.example/a tesi-finale.txt', win('cmd')],
    ['powershell -c "Set-Content tesi-finale.txt x"', win('cmd')],
  ];
  const persi = [];
  for (const [cmd, ctx] of casi) {
    const d = C.costoDettaglio(cmd, ctx);
    const finale = AL.costoFor({ type: 'ESEGUI_COMANDO', comando: cmd, _perimetro: ctx });
    if (finale < 4 && !(Array.isArray(d.cestino) && d.cestino.length)) persi.push(`${cmd}: costo ${finale}, niente nel cestino`);
  }
  expect(persi).toEqual([]);
});
