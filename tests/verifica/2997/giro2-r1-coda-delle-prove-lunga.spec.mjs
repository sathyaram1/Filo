// Verifica #2997, giro 2, rilievo 1: un file che sta ancora lavorando (un suo afterEach, o una prova registrata dopo
// una pausa da un timer) non si chiude come «ha dato l'esito di tutte le sue prove». Margine abbassato a 3 secondi.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const ROOT = resolve(process.cwd());
const MARGINE = 3000;
test.setTimeout(5 * 60_000);

function corsa(file, corpo) {
  const dir = cartellaTemporanea('filo-2997-g2-');
  try {
    writeFileSync(join(dir, file), corpo);
    const env = { ...process.env, FILO_UNIT_DIR: dir, FILO_UNIT_TETTO_FERMO_MS: '60000', FILO_UNIT_MARGINE_FINITE_MS: String(MARGINE) };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ['scripts/run-unit-tests.mjs'], { cwd: ROOT, env, encoding: 'utf8', timeout: 4 * 60_000 });
    return `${r.stdout}\n${r.stderr}`;
  } finally {
    togliCartella(dir);
  }
}

test('r1 un afterEach del file più lungo del margine non fa chiudere il file prima della prova dopo', () => {
  const out = corsa('a-aftereach-lungo.test.mjs', "import { test, afterEach } from 'node:test';\n"
    + `afterEach(() => new Promise((ok) => setTimeout(ok, ${2 * MARGINE})));\n`
    + "test('prima', () => {});\ntest('seconda dopo l\\'afterEach', () => {});\n");
  expect(out).toMatch(/^ok \d+ - seconda dopo l'afterEach$/m);
  expect(out).not.toMatch(/a-aftereach-lungo\.test\.mjs ha dato l'esito/);
});

test('r1 una prova registrata da un timer dopo una pausa più lunga del margine gira', () => {
  const out = corsa('b-tardiva.test.mjs', "import { test } from 'node:test';\n"
    + "test('subito', () => {});\n"
    + `setTimeout(() => test('tardiva', () => {}), ${2 * MARGINE});\n`);
  expect(out).toMatch(/^ok \d+ - tardiva$/m);
  expect(out).not.toMatch(/b-tardiva\.test\.mjs ha dato l'esito/);
});
