// Giro 7, rilievo 3 (era il primo del giro 6): aggiungere un nome alla riga `const { a, b } = require(…)` non cambia chi
// usa gli altri nomi, e non deve far lanciare le loro prove.

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { sceltaConLaMappa } from '../../../scripts/lib/spec-che-usano.mjs';

test('r3: un nome in più nelle graffe di un require lancia le prove di chi lo usa, non quelle degli altri nomi', () => {
  const root = cartellaTemporanea('filo-graffe-');
  const git = (...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@x', '-c', 'commit.gpgsign=false', ...a], { cwd: root, encoding: 'utf8' });
  const righe = ["const { app, session } = require('electron');", 'function vecchia() {', '  return session.x;', '}', 'function altra() {', '  return 1;', '}', 'module.exports = { vecchia, altra };'];
  mkdirSync(join(root, 'src/main'), { recursive: true });
  mkdirSync(join(root, 'tests'), { recursive: true });
  for (const n of ['uno', 'due']) writeFileSync(join(root, `tests/${n}.spec.mjs`), '');
  const scrivi = (r) => writeFileSync(join(root, 'src/main/zeta.js'), `${r.join('\n')}\n`);
  scrivi(righe);
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD').trim();
  scrivi(["const { app, session, shell } = require('electron');", ...righe.slice(1, 5), '  return shell.y;', ...righe.slice(6)]);

  const mappa = {
    versione: 1, commit: base, prove: [{ spec: 'tests/uno.spec.mjs', ms: 1000 }, { spec: 'tests/due.spec.mjs', ms: 1000 }], insiemi: [[0], [1], [0, 1]],
    file: { 'src/main/zeta.js': { carico: 2, funzioni: [[1, 8, 2], [2, 4, 0], [5, 7, 1]] } },
  };
  const { prove } = sceltaConLaMappa({ mappa, diff: git('diff', '-U0', '--no-color'), primaDi: base, root });
  const livello = (s) => prove.find((p) => p.spec === `tests/${s}.spec.mjs`)?.livello;
  expect(livello('due'), 'chi usa il nome nuovo si lancia').toBe('funzione');
  expect(livello('uno'), 'chi usa un nome che c\'era già no').not.toBe('funzione');
});
