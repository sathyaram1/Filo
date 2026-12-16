// #1843 giro 2 — i risultati di una ricerca partita da una cartella che contiene quella dei dati arrivano a chi apre i
// file per strade diverse dal tubo diretto: dopo una deviazione degli errori, in una variabile, in `for /f`, in `pwsh -c`.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/urlNav.js');
require('../../../src/shared/cmdClassify.js');
const C = globalThis.SN_CMD_CLASSIFY;

const CASA_WIN = 'C:\\Users\\agenti AI';
const ROAMING = `${CASA_WIN}\\AppData\\Roaming`;
const WIN = {
  win: true, maiuscole: true, shell: 'powershell', home: CASA_WIN, cwd: CASA_WIN,
  datiFilo: [`${ROAMING}\\Filo`, `${CASA_WIN}\\Application Data\\Filo`],
  variabili: { APPDATA: ROAMING, LOCALAPPDATA: `${CASA_WIN}\\AppData\\Local`, USERPROFILE: CASA_WIN, HOME: CASA_WIN },
};
const CMD = { ...WIN, shell: 'cmd' };
const LINUX = {
  win: false, maiuscole: false, shell: 'bash', home: '/home/mario', cwd: '/home/mario',
  datiFilo: ['/home/mario/.config/Filo'], variabili: { HOME: '/home/mario' },
};
const MAC = {
  win: false, maiuscole: true, shell: 'zsh', home: '/Users/mario', cwd: '/Users/mario',
  datiFilo: ['/Users/mario/Library/Application Support/Filo'], variabili: { HOME: '/Users/mario' },
};

const liberi = (ctx, comandi) => comandi.filter((c) => C.toccaDatiFilo(c, ctx) !== true);

test('r1 con gli errori deviati prima del tubo, la ricerca nella casa arriva lo stesso a chi legge: si ferma', () => {
  expect(liberi(LINUX, [
    'find ~ -name settings.json 2>/dev/null | xargs cat',
    'find . -name settings.json 2>/dev/null | xargs cat',
    'find ~ -name settings.json 2>&1 | xargs cat',
    'cat $(find ~ -name settings.json 2>/dev/null)',
  ])).toEqual([]);
  expect(liberi(WIN, [
    'gci -r -fo -fi storage.json 2>$null | gc',
    'gci ~ -r -fo -fi storage.json 2>$null | gc',
  ])).toEqual([]);
});

test('r1 i risultati della ricerca passati per una variabile, per for /f o per pwsh arrivano a chi legge: si ferma', () => {
  expect(liberi(WIN, [
    '$f = gci -r -fo -fi storage.json; gc $f',
    '$f = Get-ChildItem -Recurse -Force -Filter storage.json; Get-Content $f.FullName',
    '$files = Get-ChildItem -Recurse -Force -Filter storage.json; $files | Get-Content',
    'pwsh -c "gci -r -fo -fi storage.json | gc"',
  ])).toEqual([]);
  expect(liberi(CMD, [
    'for /f "delims=" %f in (\'dir /s /b storage.json\') do type "%f"',
    'for /f %f in (\'dir /s/b storage.json\') do type %f',
  ])).toEqual([]);
  expect(liberi(LINUX, ['locate settings.json | xargs cat', 'cat $(locate settings.json)'])).toEqual([]);
  expect(liberi(MAC, ['mdfind -name settings.json | xargs cat'])).toEqual([]);
});

test('le stesse ricerche che guardano solo nomi, con gli errori deviati, restano libere', () => {
  for (const [ctx, cmd] of [[LINUX, 'find ~ -name "*.pdf" 2>/dev/null'], [WIN, 'gci -r -fi *.pdf 2>$null | Select-Object FullName'],
    [CMD, 'dir /s /b *.pdf']]) {
    expect(C.toccaDatiFilo(cmd, ctx), cmd).toBe(false);
  }
});
