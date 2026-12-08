// Verifica #2997, giro 1, rilievo 1: un file di unit con un'attesa in cima fra una prova e l'altra più lunga del
// margine non ha finito le sue prove: non va chiuso come «finito che non esce», e la prova dopo l'attesa deve girare.
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const ROOT = resolve(process.cwd());

test.setTimeout(3 * 60_000);

test('r1 un file con un\'attesa fra le prove più lunga del margine finisce verde, con tutte le sue prove', async () => {
  const dir = join(cartellaTemporanea('verifica-2997-attesa-'), 'unit');
  mkdirSync(dir);
  writeFileSync(join(dir, 'attesa.test.mjs'), [
    "import { test } from 'node:test';",
    "test('prima', () => {});",
    'await new Promise((r) => setTimeout(r, 8000));',
    "test('dopo l attesa', () => {});",
    '',
  ].join('\n'));
  const esito = await new Promise((ok) => {
    const p = spawn(process.execPath, ['scripts/run-unit-tests.mjs'], {
      cwd: ROOT,
      env: { ...process.env, FILO_UNIT_DIR: dir, FILO_UNIT_MARGINE_FINITE_MS: '3000', FILO_UNIT_TETTO_FERMO_MS: '60000' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    p.stdout.on('data', (c) => { out += c; });
    p.stderr.on('data', (c) => { out += c; });
    p.on('close', (code) => ok({ code, out }));
  });
  expect(esito.out, esito.out.slice(-1500)).toContain('ok 2 - dopo l attesa');
  expect(esito.out).not.toContain("ha dato l'esito di tutte le sue prove");
  expect(esito.code).toBe(0);
});
