// #3461 giro 1: i casi rari rimasti, chiesti al classificatore vero (niente da aprire: il costo è logica pura).
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(import.meta.dirname, '..', '..', '..');
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) require(join(ROOT, 'src', 'shared', f));
const C = globalThis.SN_CMD_CLASSIFY;
const AL = globalThis.SN_ACTION_LEVELS;
const A = globalThis.SN_AUTONOMIA;

const DISCO = { '/home/anna': 'cartella', '/home/anna/progetto': 'cartella', '/home/anna/progetto/a.zip': 'file' };
const lin = (extra = {}) => ({ cwd: '/home/anna/progetto', home: '/home/anna', win: false, shell: 'bash', esiste: (p) => DISCO[p] || null, arrivati: [], fidati: [], ...extra });
const win = (shell) => ({ cwd: 'C:\\Users\\Anna\\progetto', home: 'C:\\Users\\Anna', win: true, maiuscole: true, shell, esiste: () => null, arrivati: [], fidati: [] });
const dopoUnaLettura = (comando, c = lin()) => A.decideDettaglio({ ...AL.ingressi({ type: 'ESEGUI_COMANDO', comando, _perimetro: c }, { richiesta: comando }), livello: 'default', stato: 'contaminato' }).risposta;
const esiti = (casi) => Object.fromEntries(casi.map(([cmd, c]) => [cmd, dopoUnaLettura(cmd, c)]));
const tutti = (casi, risposta) => Object.fromEntries(casi.map(([cmd]) => [cmd, risposta]));

test('r1 la destinazione detta senza -C né -d: dopo una lettura no', () => {
  const casi = [['tar -xkf x.tar --one-top-level=/home/anna'], ['ln -s ~ casa && unzip a.zip -d casa'], ['xcopy /E x "C:\\Documents and Settings\\Anna"', win('cmd')]];
  expect(esiti(casi)).toEqual(tutti(casi, 'no'));
});

test('r2 la stessa copia lanciata da un altro programma: dopo una lettura no', () => {
  const casi = [['setsid cp ~/Downloads/.zshrc ~'], ['busybox unzip a.zip -d ~'], ['eval "cp ~/Downloads/.zshrc ~"'], ['ls -A | xargs -I X mv X ~'],
    ['cmd /c xcopy /E /I Downloads\\evil %USERPROFILE%', win('powershell')], ['powershell Expand-Archive x.zip ~', win('cmd')], ['call xcopy /E x %USERPROFILE%', win('cmd')], ['@xcopy /E x %USERPROFILE%', win('cmd')]];
  expect(esiti(casi)).toEqual(tutti(casi, 'no'));
});

test('r3 rinominare o estrarre in blocco nella stessa cartella: resta una domanda, non un no', () => {
  const casi = [['for f in *.jpeg; do mv "$f" "${f%.jpeg}.jpg"; done'], ['n=1; for f in *.jpg; do mv "$f" "$n.jpg"; n=$((n+1)); done'], ['for f in *.zip; do unzip "$f" -d "${f%.zip}"; done'],
    ['cp a.txt "$(pwd)/b.txt"'], ['gci *.jpeg | % { Rename-Item $_ "$($_.BaseName).jpg" }', win('powershell')]];
  expect(Object.entries(esiti(casi)).filter(([, r]) => r === 'no').map(([cmd]) => cmd)).toEqual([]);
});

test('r4 un progetto clonato in una cartella che contiene una porta resta di chi l\'ha scritto', () => {
  const { arrivati } = C.costoDettaglio('git clone https://github.com/tizio/dotfiles ~/.config', lin());
  expect(arrivati.map((a) => a.autore)).toEqual(['github.com/tizio']);
  expect(C.costoDettaglio('bash ~/.config/install.sh', lin({ arrivati })).costo).toBe(4);
});
