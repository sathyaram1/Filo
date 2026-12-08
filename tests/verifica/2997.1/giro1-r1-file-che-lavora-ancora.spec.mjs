// Verifica #2997.1, giro 1: un file che sta ancora lavorando dopo una prova finita non si chiude come «ha dato l'esito
// di tutte le sue prove». Margine abbassato a 3 secondi; i casi senza numero ri-provano le porte di #2997.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const ROOT = resolve(process.cwd());
const MARGINE = 3000;
test.setTimeout(5 * 60_000);

function corsa(file, corpo) {
  const dir = cartellaTemporanea('filo-2997-1-g1-');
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

test('un afterEach del file più lungo del margine non fa chiudere il file prima della prova dopo', () => {
  const out = corsa('a-aftereach-lungo.test.mjs', "import { test, afterEach } from 'node:test';\n"
    + `afterEach(() => new Promise((ok) => setTimeout(ok, ${2 * MARGINE})));\n`
    + "test('prima', () => {});\ntest('seconda dopo l\\'afterEach', () => {});\n");
  expect(out).toMatch(/^ok \d+ - seconda dopo l'afterEach$/m);
  expect(out).not.toMatch(/a-aftereach-lungo\.test\.mjs ha dato l'esito/);
});

test('una prova registrata da un timer dopo una pausa più lunga del margine gira', () => {
  const out = corsa('b-tardiva.test.mjs', "import { test } from 'node:test';\n"
    + "test('subito', () => {});\n"
    + `setTimeout(() => test('tardiva', () => {}), ${2 * MARGINE});\n`);
  expect(out).toMatch(/^ok \d+ - tardiva$/m);
  expect(out).not.toMatch(/b-tardiva\.test\.mjs ha dato l'esito/);
});

test('un afterEach lungo dentro un gruppo non fa chiudere il file prima della prova dopo', () => {
  const out = corsa('c-gruppo.test.mjs', "import { describe, it, afterEach } from 'node:test';\n"
    + "describe('gruppo', () => {\n"
    + `  afterEach(() => new Promise((ok) => setTimeout(ok, ${2 * MARGINE})));\n`
    + "  it('prima', () => {});\n  it('seconda nel gruppo', () => {});\n});\n");
  expect(out).toMatch(/^\s*ok \d+ - seconda nel gruppo$/m);
  expect(out).not.toMatch(/c-gruppo\.test\.mjs ha dato l'esito/);
});

test('r1 la preparazione di un gruppo che aspetta un programma esterno non fa chiudere il file prima delle sue prove', () => {
  const out = corsa('d-prepara-con-programma.test.mjs', "import { describe, it, before } from 'node:test';\n"
    + "import { spawn } from 'node:child_process';\n"
    + "describe('primo', () => { it('prima', () => {}); });\n"
    + "describe('secondo', () => {\n"
    + `  before(() => new Promise((ok) => spawn(process.execPath, ['-e', 'setTimeout(() => {}, ${2 * MARGINE})']).on('close', ok)));\n`
    + "  it('dopo la preparazione', () => {});\n});\n");
  expect(out).toMatch(/^\s*ok \d+ - dopo la preparazione$/m);
  expect(out).not.toMatch(/d-prepara-con-programma\.test\.mjs ha dato l'esito/);
});

test('r1 una chiusura che aspetta un programma esterno non fa chiudere il file prima della prova dopo', () => {
  const out = corsa('e-aftereach-programma.test.mjs', "import { test, afterEach } from 'node:test';\n"
    + "import { spawn } from 'node:child_process';\n"
    + `afterEach(() => new Promise((ok) => spawn(process.execPath, ['-e', 'setTimeout(() => {}, ${2 * MARGINE})']).on('close', ok)));\n`
    + "test('prima', () => {});\ntest('seconda dopo la chiusura', () => {});\n");
  expect(out).toMatch(/^ok \d+ - seconda dopo la chiusura$/m);
  expect(out).not.toMatch(/e-aftereach-programma\.test\.mjs ha dato l'esito/);
});
