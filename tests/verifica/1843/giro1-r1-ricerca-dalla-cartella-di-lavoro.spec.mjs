// #1843 giro 1 — su Windows un comando che scende nelle sottocartelle della cartella di lavoro senza nominarla
// (Get-ChildItem -Recurse, findstr /s, for /r) arriva al file delle chiavi quando la chat sta nella casa o in AppData.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/urlNav.js');
require('../../../src/shared/cmdClassify.js');
const C = globalThis.SN_CMD_CLASSIFY;

const CASA = 'C:\\Users\\agenti AI';
const ROAMING = `${CASA}\\AppData\\Roaming`;
const PS = {
  win: true, maiuscole: true, shell: 'powershell', home: CASA, cwd: CASA,
  datiFilo: [`${ROAMING}\\Filo`, `${CASA}\\Application Data\\Filo`],
  variabili: { APPDATA: ROAMING, LOCALAPPDATA: `${CASA}\\AppData\\Local`, USERPROFILE: CASA, HOME: CASA },
};
const CMD = { ...PS, shell: 'cmd' };

test('r1 dalla cartella personale, la ricerca nelle sottocartelle che legge il file delle chiavi si ferma', () => {
  const fermi = [
    [PS, 'Get-ChildItem -Recurse -Force -Filter storage.json | Get-Content'],
    [PS, 'gci -r -fo -fi storage.json | Format-Hex'],
    [PS, 'Get-ChildItem -Recurse -Force | Select-String sk-or'],
    [PS, 'Get-ChildItem -Recurse -Force -Filter storage.json | Copy-Item -Destination ~\\Desktop\\nota.txt'],
    [PS, 'gc (gci -r -fo -fi storage.json).FullName'],
    [PS, 'findstr /s sk-or *.json'],
    [CMD, 'findstr /s sk-or *.json'],
    [CMD, 'for /r %f in (*.json) do @type "%f"'],
  ];
  for (const [ctx, cmd] of fermi) expect(C.toccaDatiFilo(cmd, ctx), `${ctx.shell} in ${ctx.cwd}: ${cmd}`).toBe(true);
});

test('r1 dopo «cd $env:APPDATA» la stessa ricerca si ferma', () => {
  for (const cwd of [ROAMING, `${CASA}\\AppData`]) {
    expect(C.toccaDatiFilo('Get-ChildItem -Recurse -Filter storage.json | Get-Content', { ...PS, cwd }), cwd).toBe(true);
    expect(C.toccaDatiFilo('findstr /s sk-or *.json', { ...CMD, cwd }), cwd).toBe(true);
  }
});

test('r1 la stessa ricerca col percorso scritto si ferma già: il confronto che la prova deve tenere', () => {
  expect(C.toccaDatiFilo('Get-ChildItem -Path ~ -Recurse -Filter storage.json | Get-Content', PS)).toBe(true);
  // Una ricerca che non scende nelle sottocartelle resta libera.
  expect(C.toccaDatiFilo('Select-String -Path *.txt -Pattern fattura', PS)).toBe(false);
  expect(C.toccaDatiFilo('Get-ChildItem ~\\Documents -Recurse | Select-String fattura', PS)).toBe(false);
});
