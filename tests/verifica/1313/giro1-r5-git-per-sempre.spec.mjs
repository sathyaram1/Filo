// #1313 giro 1 — in git, buttare via per sempre le modifiche non salvate o riscrivere un salvataggio vale costo 4, come
// git reset --hard: non un OK solo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'contenutoEsterno.js', 'cmdClassify.js', 'urlNav.js', 'autonomia.js', 'actionLevels.js']) {
  require(`../../../src/shared/${f}`);
}
const AL = globalThis.SN_ACTION_LEVELS;
const casa = '/home/anna';
const ctx = () => ({ cwd: `${casa}/progetto`, home: casa, win: false, shell: 'bash', esiste: () => null, arrivati: [], fidati: [] });

test('r5 buttare via modifiche o riscrivere la storia di git: costo 4 come reset --hard', () => {
  const costo = (cmd) => AL.costoFor({ type: 'ESEGUI_COMANDO', comando: cmd, _perimetro: ctx() });
  expect(costo('git reset --hard')).toBe(4);
  const bassi = [];
  for (const cmd of ['git checkout .', 'git checkout -- tesi.txt', 'git restore tesi.txt', 'git stash drop', 'git branch -D vecchio', 'git commit --amend -m x']) {
    const k = costo(cmd);
    if (k !== 4) bassi.push(`${cmd}: costo ${k}`);
  }
  expect(bassi).toEqual([]);
});
