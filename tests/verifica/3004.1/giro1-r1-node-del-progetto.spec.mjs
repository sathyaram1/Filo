// Verifica #3004.1 giro 1: la sentinella del deposito rotto deve essere verde col Node che il progetto dichiara
// (.node-version, lo stesso di GitHub), non solo con quello che il contenitore ha per caso.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function nodeDelProgetto() {
  const voluto = readFileSync(join(REPO, '.node-version'), 'utf8').trim();
  if (process.versions.node.split('.')[0] === voluto.split('.')[0]) return process.execPath;
  const r = spawnSync('npx', ['-y', `node@${voluto}`, '-p', 'process.execPath'], { encoding: 'utf8', shell: process.platform === 'win32' });
  expect(r.status, `Node ${voluto} non trovato: ${r.stderr}`).toBe(0);
  return r.stdout.trim().split('\n').pop();
}

test('r1 la sentinella del deposito rotto è verde col Node del progetto', () => {
  test.setTimeout(240_000);
  const node = nodeDelProgetto();
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.NODE_OPTIONS;
  const r = spawnSync(node, ['--test', join('tests', 'unit', 'rilascioDepositoRotto.test.mjs')], { cwd: REPO, env, encoding: 'utf8', timeout: 200_000 });
  expect(r.status, `${r.stdout}\n${r.stderr}`.slice(-4000)).toBe(0);
});
