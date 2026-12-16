// #1313 giro 3 — in git, perdere per sempre il lavoro non salvato costa 4, e togliere un file dall'area di
// salvataggio senza toccarlo non è una perdita.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) {
  require(`../../../src/shared/${f}`);
}
const C = globalThis.SN_CMD_CLASSIFY;
const lin = () => ({ cwd: '/home/anna/progetto', home: '/home/anna', win: false, shell: 'bash', esiste: () => null, arrivati: [], fidati: [] });

test('r7 git rm -f e git worktree remove --force buttano via le modifiche non salvate: costo 4', () => {
  const bassi = ['git rm -f tesi.txt', 'git worktree remove --force ../wt']
    .filter((cmd) => C.costoDettaglio(cmd, lin()).costo < 4);
  expect(bassi).toEqual([]);
});

test('r7 git restore --staged non perde niente: costo 2', () => {
  const d = C.costoDettaglio('git restore --staged tesi.txt', lin());
  expect(`${d.costo} «${d.motivo}»`).toMatch(/^2 /);
});
