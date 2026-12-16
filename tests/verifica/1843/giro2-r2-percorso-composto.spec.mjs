// #1843 giro 2 — il percorso della cartella dati scritto con i modi comuni di comporre un percorso (Join-Path, il valore di
// riserva di una variabile in bash, dirname): le parti sono scritte nel comando, come la somma di stringhe che già si ferma.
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
const LINUX = {
  win: false, maiuscole: false, shell: 'bash', home: '/home/mario', cwd: '/home/mario',
  datiFilo: ['/home/mario/.config/Filo'], variabili: { HOME: '/home/mario' },
};

const liberi = (ctx, comandi) => comandi.filter((c) => C.toccaDatiFilo(c, ctx) !== true);

test('r2 il file delle chiavi scritto con Join-Path o col valore di riserva di bash si ferma', () => {
  // La somma di stringhe e [IO.Path]::Combine si fermano già: Join-Path è lo stesso percorso.
  expect(C.toccaDatiFilo("gc ($env:APPDATA + '\\Filo\\storage.json')", WIN)).toBe(true);
  expect(liberi(WIN, [
    "gc (Join-Path $env:APPDATA 'Filo\\storage.json')",
    'gc (Join-Path $env:APPDATA Filo storage.json)',
    "gc (Join-Path -Path $env:APPDATA -ChildPath 'Filo\\storage.json')",
    'Set-Location (Join-Path $env:APPDATA Filo); gc storage.json',
  ])).toEqual([]);
  expect(liberi(LINUX, [
    'cat ${XDG_CONFIG_HOME:-$HOME/.config}/Filo/settings.json',
    'cat "$(dirname ~/.config/x)/Filo/settings.json"',
  ])).toEqual([]);
  // Un'altra cartella composta allo stesso modo resta libera.
  expect(C.toccaDatiFilo("gc (Join-Path $env:APPDATA 'Code\\User\\settings.json')", WIN)).toBe(false);
});
