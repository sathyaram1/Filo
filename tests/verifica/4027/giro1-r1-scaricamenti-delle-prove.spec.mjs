// La rete chiusa ferma anche ciò che le prove scaricano per girare: ffmpeg dove il sistema non l'ha (GitHub, il PC), e le
// liste vere di uAssets. Su main i tre casi sono verdi.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
let base;
test.beforeAll(() => {
  base = mkdtempSync(join(tmpdir(), 'filo-4027-'));
  mkdirSync(join(base, 'bin'));
  mkdirSync(join(base, 'tmp'));
  // Un ffmpeg che non funziona davanti agli altri: il sistema di chi non l'ha.
  writeFileSync(join(base, 'bin', 'ffmpeg'), '#!/bin/sh\nexit 127\n', { mode: 0o755 });
});
test.afterAll(() => rmSync(base, { recursive: true, force: true }));

/** L'ambiente di chi lancia il comando da una shell, senza la rete già chiusa da questa corsa. */
function ambiente(inPiu = {}) {
  const env = { ...process.env, ...inPiu };
  for (const k of ['NODE_TEST_CONTEXT', 'FILO_PROVE_SENZA_RETE', 'TEST_WORKER_INDEX', 'TEST_PARALLEL_INDEX']) delete env[k];
  return env;
}
const senzaFfmpeg = () => ambiente({ PATH: join(base, 'bin') + delimiter + process.env.PATH, FILO_FFMPEG: '', TMPDIR: join(base, 'tmp') });
const playwright = (args, env) => spawnSync(process.execPath, [join(REPO, 'node_modules', '@playwright', 'test', 'cli.js'), 'test', ...args, '--reporter=line'],
  { cwd: REPO, env, encoding: 'utf8', timeout: 280_000 });

test('r1 gli unit dei video girano anche dove ffmpeg non è installato', () => {
  test.setTimeout(300_000);
  const r = spawnSync(process.execPath, ['scripts/run-unit-tests.mjs', '--solo', 'tests/unit/videoFintoElenco.test.mjs'], { cwd: REPO, env: senzaFfmpeg(), encoding: 'utf8', timeout: 280_000 });
  expect(r.status, `${r.stdout}${r.stderr}`.slice(-1500)).toBe(0);
});

test('r1 gli spec delle clip si caricano anche dove ffmpeg non è installato', () => {
  test.setTimeout(300_000);
  const r = playwright(['tests/clip-video.spec.mjs', '-g', 'non si scarica per tagliarlo'], senzaFfmpeg());
  expect(r.stdout, `${r.stdout}${r.stderr}`.slice(-1500)).toContain('1 passed');
});

test('r1 la prova con le liste vere di uAssets gira, non si salta', () => {
  test.setTimeout(300_000);
  const r = playwright(['tests/youtube-blocco.spec.mjs', '-g', 'regole vere scaricate'], ambiente());
  expect(r.stdout, `${r.stdout}${r.stderr}`.slice(-1500)).toContain('1 passed');
});
