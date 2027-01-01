// #2401 giro 1, r1: la parola «del» in un commento, in un ciclo o in un documento fa passare una lettura per una
// cancellazione, e il comando vuole la parola «conferma».
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/cmdClassify.js');
require('../../../src/shared/actionLevels.js');
const COMANDO = globalThis.SN_LIVELLI_TERMINALE.REGISTRY.ESEGUI_COMANDO;
const costo = (comando, shell) => COMANDO.costo({ type: 'ESEGUI_COMANDO', comando, _perimetro: { cwd: '/home/u/p', home: '/home/u', win: false, shell } }, {});

test('r1 — una lettura che contiene la parola «del» parte da sola', () => {
  for (const shell of ['sh', 'bash', 'zsh']) {
    for (const comando of [
      '# contenuto del file\ncat a.txt',
      'for f in *.txt; do echo "nome del file $f"; cat "$f"; done',
      'if [ -f a.txt ]; then echo "contenuto del file"; cat a.txt; fi',
      'cat <<FINE\nnome del file\nFINE',
      'x="nome del file"; echo "$x"',
      'LC_ALL=C grep del a.txt',
      '! grep del a.txt',
      'if grep -q del a.txt; then echo si; fi',
      'for f in del rm; do echo $f; done',
    ]) expect.soft(costo(comando, shell), `${shell}: ${comando}`).toBe(0);
  }
});

test('r1 — una cancellazione vera vuole ancora la parola', () => {
  for (const comando of ['# nota\nrm a.txt', 'for f in *.txt; do rm "$f"; done', 'if ls; then rm a; fi', 'LC_ALL=C rm a', '! rm a', 'cat <<FINE\n$(rm a)\nFINE', 'sudo rm a', 'sh -c "rm a"', 'ls | xargs rm', 'find . -exec rm {} \\;']) {
    expect.soft(costo(comando, 'sh'), comando).toBe(4);
  }
});
