// Verifica #2997.1, giro 2: un file che registra una prova quando un programma esterno finisce non si chiude come «ha
// dato l'esito di tutte le sue prove» mentre aspetta. Margine abbassato a 3 secondi.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const ROOT = resolve(process.cwd());
const MARGINE = 3000;
test.setTimeout(5 * 60_000);

test('r1 una prova registrata alla fine di un programma esterno più lungo del margine gira', () => {
  const dir = cartellaTemporanea('filo-2997-1-g2-');
  try {
    writeFileSync(join(dir, 'b-prova-dopo-programma.test.mjs'), "import { test } from 'node:test';\n"
      + "import { spawn } from 'node:child_process';\n"
      + "test('subito', () => {});\n"
      + `spawn(process.execPath, ['-e', 'setTimeout(() => {}, ${2 * MARGINE})']).on('close', () => test('dopo il programma', () => {}));\n`);
    const env = { ...process.env, FILO_UNIT_DIR: dir, FILO_UNIT_TETTO_FERMO_MS: '60000', FILO_UNIT_MARGINE_FINITE_MS: String(MARGINE) };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ['scripts/run-unit-tests.mjs'], { cwd: ROOT, env, encoding: 'utf8', timeout: 4 * 60_000 });
    const out = `${r.stdout}\n${r.stderr}`;
    expect(out).toMatch(/^ok \d+ - dopo il programma$/m);
    expect(out).not.toMatch(/b-prova-dopo-programma\.test\.mjs ha dato l'esito/);
  } finally {
    togliCartella(dir);
  }
});
