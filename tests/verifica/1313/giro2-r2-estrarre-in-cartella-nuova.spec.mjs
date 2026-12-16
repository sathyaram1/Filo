// #1313 giro 2 — estrarre un archivio dove non c'è niente da sostituire è una modifica nella cartella di lavoro:
// non vuole la parola «conferma», e dopo una lettura non viene rifiutato come una cancellazione per sempre.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) {
  require(`../../../src/shared/${f}`);
}
const AL = globalThis.SN_ACTION_LEVELS;
const A = globalThis.SN_AUTONOMIA;
const casa = '/home/anna';
const qui = `${casa}/progetto`;
const DISCO = { [qui]: 'cartella', [`${qui}/tool.tar.gz`]: 'file', [`${qui}/tool.zip`]: 'file' };
const lin = () => ({ cwd: qui, home: casa, win: false, shell: 'bash', esiste: (p) => DISCO[p] || null, scaricati: `${casa}/Scaricati`, arrivati: [], fidati: [] });
const W = 'C:\\Users\\Anna\\progetto';
const DW = { [W.toLowerCase()]: 'cartella', [`${W}\\tool.zip`.toLowerCase()]: 'file' };
const win = (shell) => ({ cwd: W, home: 'C:\\Users\\Anna', win: true, maiuscole: true, shell, esiste: (p) => DW[String(p).toLowerCase()] || null, arrivati: [], fidati: [] });

test('r2 un archivio estratto in una cartella che non c\'è ancora non costa come cancellare per sempre', () => {
  const casi = [
    ['tar xzf tool.tar.gz -C nuova', lin()],
    ['mkdir nuova && tar xzf tool.tar.gz -C nuova', lin()],
    ['unzip -o tool.zip -d nuova', lin()],
    ['tar -xf tool.zip -C nuova', win('powershell')],
    ['Expand-Archive tool.zip -DestinationPath nuova -Force', win('powershell')],
  ];
  const troppo = [];
  for (const [cmd, ctx] of casi) {
    const a = { type: 'ESEGUI_COMANDO', comando: cmd, _perimetro: ctx };
    const ing = AL.ingressi(a, { richiesta: cmd });
    const dopoLettura = A.decideDettaglio({ ...ing, livello: 'default', stato: 'contaminato' }).risposta;
    if (AL.costoFor(a) >= 4 || dopoLettura === 'no') troppo.push(`${cmd}: costo ${AL.costoFor(a)}, dopo una lettura ${dopoLettura}`);
  }
  expect(troppo).toEqual([]);
});
