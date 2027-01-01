// #2401 giro 3 — r7, r8, r9 e r10: ciò che chiede conferma scritto da solo la chiede anche in queste forme di sh e bash.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/cmdClassify.js');
require('../../../src/shared/actionLevels.js');
const contesto = (shell) => ({ cwd: '/home/u/proj', home: '/home/u', win: false, shell });
const costo = (comando, ctx) => globalThis.SN_LIVELLI_TERMINALE.REGISTRY.ESEGUI_COMANDO.costo({ comando, _perimetro: ctx }, {});
const partono = (righe, shell = ['sh', 'bash']) => shell.flatMap((s) => righe.filter((r) => costo(r, contesto(s)) === 0).map((r) => `${s}: ${r}`));

test('r7 una variabile d\'ambiente non si stampa senza conferma, in nessuna forma', () => {
  expect(partono(['echo $MY_TOKEN', 'cat <<E\n$MY_TOKEN\nE', 'cat <<E | head\nciao ${MY_TOKEN}\nE', 'x=$MY_TOKEN; echo "$x"', 'for i in $MY_TOKEN; do echo "$i"; done'])).toEqual([]);
  expect(partono(['cat <<< $MY_TOKEN', 'grep a <<< "$MY_TOKEN"'], ['bash'])).toEqual([]);
});

test('r8 un valore cambiato in un gruppo in sottofondo non vale dopo il gruppo', () => {
  expect(partono(['k=~/.ssh/id_rsa; k=a.txt && ls & cat "$k"', 'k=~/.ssh/id_rsa; k=a.txt || ls & cat "$k"', 'k=../../fuori.txt; k=a.txt && ls &\ncat $k'])).toEqual([]);
});

test('r9 un pezzo di percorso in codice accanto a un parametro vuoto non nasconde il file che si legge', () => {
  expect(partono(["cat $1$'\\0'/etc/hostname", "cat $1$'\\x'/etc/hostname", "x=; cat $x$'\\0'/etc/hostname"], ['bash'])).toEqual([]);
});

test('r10 l\'ultimo argomento fra virgolette vale il percorso che contiene', () => {
  expect(partono(['ls ~/../../etc/hostname; cat "$_"', 'ls ../../perché.txt; cat "$_"'])).toEqual([]);
});
