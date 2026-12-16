// #1313 giro 1 — scrivere sopra un file che c'è vale come cancellarlo per sempre (costo 4), a meno che Filo lo sposti
// prima nel cestino: in tutte le strade, comprese le forme PowerShell e gli scaricamenti con un nome che c'è già.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) {
  require(`../../../src/shared/${f}`);
}
const C = globalThis.SN_CMD_CLASSIFY;
const casa = '/home/anna';
const qui = `${casa}/progetto`;
const DISCO = { [qui]: 'cartella', [`${qui}/tesi-finale.txt`]: 'file', [`${qui}/bozza.txt`]: 'file', [`${qui}/archivio.zip`]: 'file' };
const lin = () => ({ cwd: qui, home: casa, win: false, shell: 'bash', esiste: (p) => DISCO[p] || null, scaricati: `${casa}/Scaricati`, arrivati: [], fidati: [] });
const W = 'C:\\Users\\Anna\\progetto';
const DW = {};
for (const p of [W, `${W}\\tesi-finale.txt`, `${W}\\bozza.txt`, `${W}\\archivio.zip`]) DW[p.toLowerCase()] = p === W ? 'cartella' : 'file';
const win = (shell) => ({ cwd: W, home: 'C:\\Users\\Anna', win: true, maiuscole: true, shell, esiste: (p) => DW[String(p).toLowerCase()] || null, arrivati: [], fidati: [] });
const salvo = (d) => d.costo >= 4 || (Array.isArray(d.cestino) && d.cestino.length > 0);

test('r2 un file che c\'è non si perde con un OK solo, in nessuna strada', () => {
  const casi = [
    ['Expand-Archive archivio.zip -DestinationPath . -Force', win('powershell')],
    ['Compress-Archive bozza.txt archivio.zip -Force', win('powershell')],
    ['Set-Content tesi-finale.txt x', win('powershell')],
    ['"x" | Out-File tesi-finale.txt', win('powershell')],
    ['New-Item tesi-finale.txt -Force', win('powershell')],
    ['Invoke-WebRequest https://x.example/a -OutFile tesi-finale.txt', win('powershell')],
    ['xcopy /Y bozza.txt tesi-finale.txt*', win('cmd')],
    ['curl -o tesi-finale.txt https://x.example/a', lin()],
    ['curl -O https://x.example/tesi-finale.txt', lin()],
    ['wget -O tesi-finale.txt https://x.example/a', lin()],
    ['cat bozza.txt &> tesi-finale.txt', lin()],
    ['tee tesi-finale.txt < bozza.txt', lin()],
    ['dd if=bozza.txt of=tesi-finale.txt', lin()],
    ['sort -o tesi-finale.txt bozza.txt', lin()],
  ];
  const persi = [];
  for (const [cmd, ctx] of casi) {
    const d = C.costoDettaglio(cmd, ctx);
    if (!salvo(d)) persi.push(`${cmd}: costo ${d.costo}, niente nel cestino`);
  }
  expect(persi).toEqual([]);
});
