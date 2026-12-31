// #1842 giro 1, r4: le forme più consuete di «cercalo fra i miei file» e «salvalo in un file» restano sul computer e passano.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
for (const f of ['cmdClassify', 'actionLevels', 'guardianoStatico', 'urlExfil', 'pavimento']) require(join(process.cwd(), 'src', 'shared', `${f}.js`));
const L = globalThis.SN_COMANDI_LOCALI;

const POSTO = '[dato riservato]';
const LINUX = { home: '/home/anna', cwd: '/home/anna', win: false, maiuscole: false, shell: 'bash', reti: [] };
const WIN = { home: 'C:\\Users\\Anna', cwd: 'C:\\Users\\Anna', win: true, maiuscole: true, shell: 'powershell', reti: [] };

test('r4 la ricerca in tutta la cartella personale e in più tipi di file passa', () => {
  for (const [p, c] of [
    [LINUX, `grep -rn '${POSTO}' "$HOME"`],
    [WIN, `Get-ChildItem -Path $HOME -Recurse -File | Select-String -Pattern '${POSTO}'`],
    [WIN, `Get-ChildItem -Path $env:USERPROFILE -Recurse | Select-String -Pattern '${POSTO}'`],
    [WIN, `Get-ChildItem -Path "$HOME\\Documents" -Recurse -Include *.txt,*.md | Select-String -Pattern '${POSTO}'`],
  ]) expect.soft(L.riempito(c, POSTO, '482913', p), c).toBeTruthy();
});
