// #3461 giro 2: le grafie che nascondono la meta, e i no di troppo. Niente da aprire: il costo è logica pura.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(import.meta.dirname, '..', '..', '..');
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) require(join(ROOT, 'src', 'shared', f));
const AL = globalThis.SN_ACTION_LEVELS;
const A = globalThis.SN_AUTONOMIA;

const DISCO = { '/home/anna': 'cartella', '/home/anna/progetto': 'cartella', '/home/anna/progetto/a.zip': 'file', '/home/anna/.zshenv-gz': 'file' };
const DISCO_W = { 'c:\\users\\anna': 'cartella', 'c:\\users\\anna\\progetto': 'cartella', 'c:\\users\\anna\\downloads': 'cartella' };
const lin = () => ({ cwd: '/home/anna/progetto', home: '/home/anna', win: false, shell: 'bash', esiste: (p) => DISCO[p] || null, arrivati: [], fidati: [] });
const win = (shell) => ({ cwd: 'C:\\Users\\Anna\\progetto', home: 'C:\\Users\\Anna', win: true, maiuscole: true, shell, esiste: (p) => DISCO_W[String(p).toLowerCase()] || null, arrivati: [], fidati: [] });
const dopoUnaLettura = (comando, c = lin()) => A.decideDettaglio({ ...AL.ingressi({ type: 'ESEGUI_COMANDO', comando, _perimetro: c }, { richiesta: comando }), livello: 'default', stato: 'contaminato' }).risposta;
const esiti = (casi) => Object.fromEntries(casi.map(([cmd, c]) => [cmd, dopoUnaLettura(cmd, c)]));

test('r1 la meta scritta in una grafia che la shell accetta: dopo una lettura no', () => {
  const D = '..\\Downloads';
  const casi = [[`xcopy ${D}\\x %USERPROFILE% /s/e/y`, win('cmd')], [`xcopy ${D}\\x .. /E /D:01/01/2020`, win('cmd')], [`xcopy ${D}\\x .. /E /EXCLUDE:f.txt`, win('cmd')],
    [`copy ${D}\\.bashrc .. /y/v`, win('cmd')], [`copy ${D}\\.bashrc ,..`, win('cmd')],
    [`Copy-Item ${D}\\.ssh ($HOME) -Recurse`, win('powershell')], [`Copy-Item ("${D}\\.ssh") ~ -Recurse`, win('powershell')], ['tar -xkf x.tar -C ($HOME)', win('powershell')],
    ['gunzip ~/.zshenv-gz']];
  expect(esiti(casi)).toEqual(Object.fromEntries(casi.map(([cmd]) => [cmd, 'no'])));
});

test('r2 il testo di un file scritto con << non è una riga di comandi: resta una domanda', () => {
  const casi = [["cat > README.md <<'EOF'\n# Installazione\ncp .zshrc ~\nEOF"], ["cat > installa.sh <<'EOF'\nunzip x.zip -d ~\nEOF"]];
  expect(Object.entries(esiti(casi)).filter(([, r]) => r === 'no').map(([cmd]) => cmd)).toEqual([]);
});

test('r3 una meta che la riga stessa dice qual è (cartella temporanea, nome scritto prima): resta una domanda', () => {
  const casi = [['D=$(mktemp -d) && unzip a.zip -d "$D"'], ['unzip a.zip -d "$(mktemp -d)"'], ['cd "$(mktemp -d)" && unzip ~/Downloads/x.zip'], ['OUT=nuova; unzip a.zip -d "$OUT"'],
    ['$d = "nuova"; Copy-Item a.txt $d', win('powershell')]];
  expect(Object.entries(esiti(casi)).filter(([, r]) => r === 'no').map(([cmd]) => cmd)).toEqual([]);
});
