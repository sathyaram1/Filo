// #2601: chi lancia le prove nel contenitore, col Node 22 davanti, le corre col Node di .node-version, quello di GitHub.

import { test, expect } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const VOLUTO = readFileSync(resolve(ROOT, '.node-version'), 'utf8').trim();
const VECCHIO = '/opt/node22/bin';

test.skip(!existsSync(`${VECCHIO}/node`) || !existsSync(`/opt/node${VOLUTO}/bin/node`), 'serve il contenitore coi due Node');

test('gli spec girano col Node di GitHub, e così i node che lanciano', () => {
  expect(process.versions.node.split('.')[0]).toBe(VOLUTO);
  expect(execFileSync('node', ['-p', 'process.versions.node'], { encoding: 'utf8' }).split('.')[0]).toBe(VOLUTO);
});

test('npm run test:unit lanciato dal 22 gira col Node di GitHub', () => {
  const env = { ...process.env, PATH: `${VECCHIO}:${process.env.PATH}` };
  expect(execFileSync('node', ['-v'], { env, encoding: 'utf8' })).toMatch(/^v22\./);
  // Titolo della prova e uscita del lanciatore: `nodeDeiWorkflow` è verde su ogni Node, l'eseguibile lo dice il reporter.
  const reporter = 'data:text/javascript,export default async function*(s){for await(const e of s);yield "GIRA "+process.version+"\\n"}';
  const r = spawnSync('npm', ['run', 'test:unit', '--', `--test-reporter=${reporter}`, '--test-reporter-destination=stdout', '--solo', 'tests/unit/nodeDeiWorkflow.test.mjs'], { cwd: ROOT, env, encoding: 'utf8' });
  expect(r.status, r.stdout + r.stderr).toBe(0);
  expect(r.stdout).toContain(`GIRA v${VOLUTO}.`);
});
