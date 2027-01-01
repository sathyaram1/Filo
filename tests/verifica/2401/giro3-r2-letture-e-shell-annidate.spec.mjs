// #2401 giro 3 — r2, r3, r4 e r5, sul costo che fa comparire la conferma e sul cestino.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/cmdClassify.js');
require('../../../src/shared/actionLevels.js');
const POSIX = ['sh', 'bash'].map((shell) => ({ cwd: '/home/u/proj', home: '/home/u', win: false, shell }));
const costo = (comando, ctx) => globalThis.SN_LIVELLI_TERMINALE.REGISTRY.ESEGUI_COMANDO.costo({ comando, _perimetro: ctx }, {});
const chiedono = (righe) => POSIX.flatMap((ctx) => righe.filter((r) => costo(r, ctx) > 0).map((r) => `${ctx.shell}: ${r}`));

test('r2 una lettura che tiene un valore in un nome tutto maiuscolo parte da sola', () => {
  expect(chiedono(['for FILE in *.txt; do echo "$FILE"; done', 'DIR=src; ls "$DIR"', 'NUM=$(ls | wc -l); echo "Ci sono $NUM file"', 'BRANCH=$(git branch --show-current); echo "$BRANCH"'])).toEqual([]);
});

test('r3 una condizione sul testo scritto da una lettura parte da sola', () => {
  expect(chiedono(['if [ -z "$(ls -A src)" ]; then echo vuota; fi', '[ "$(ls | wc -l)" -gt 3 ] && echo tanti', 'test -n "$(git status --porcelain)" && echo sporco',
    'n=$(ls | wc -l); [ "$n" -gt 3 ] && echo tanti'])).toEqual([]);
});

test('r4 un comando dato a un\'altra shell vale lo stesso anche se non è da solo nella riga', () => {
  const cestino = (comando, ctx) => globalThis.SN_CMD_CLASSIFY.costoDettaglio(comando, { ...ctx, esiste: () => 'file' }).cestino;
  for (const ctx of POSIX) {
    expect(costo('cd src && bash -c "git reset --hard"', ctx)).toBe(costo('bash -c "git reset --hard"', ctx));
    expect(cestino('ls; bash -c "mv a.txt b.txt"', ctx)).toEqual(cestino('bash -c "mv a.txt b.txt"', ctx));
  }
});

test('r5 quanto pesa o quante righe ha ogni voce della cartella parte da solo', () => {
  expect(chiedono(['du -sh *', 'wc -l *', 'for d in *; do du -sh "$d"; done'])).toEqual([]);
});
