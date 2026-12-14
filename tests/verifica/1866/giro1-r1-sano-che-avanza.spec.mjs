// Verifica #1866 giro 1, rilievo 1: due file appesi e un file sano che va avanti (una prova ogni 3 s) ma dura più del
// tetto. Il sano non deve essere chiuso come fermo: le sue prove arrivano in fondo, e nessun rosso lo nomina.

import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const APPESO = "import { test } from 'node:test';\ntest('appeso', () => new Promise(() => { setInterval(() => {}, 1000); }));\n";
const AVANZA = "import { test } from 'node:test';\nconst passo = () => new Promise((ok) => setTimeout(ok, 3000));\n"
  + 'for (let i = 1; i <= 4; i++) test(`sano che avanza ${i}`, passo);\n';
const SANO = "import { test } from 'node:test';\ntest('sano in fondo', () => {});\n";

test('r1 un file sano che va avanti non si chiude insieme agli appesi', async () => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('filo-1866-r1-');
  try {
    writeFileSync(join(dir, 'c1.test.mjs'), APPESO);
    writeFileSync(join(dir, 'c2.test.mjs'), APPESO);
    writeFileSync(join(dir, 'c3.test.mjs'), AVANZA);
    writeFileSync(join(dir, 'c4.test.mjs'), SANO);
    const r = spawnSync(process.execPath, ['scripts/run-unit-tests.mjs', '--test-concurrency=3'], {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, FILO_UNIT_DIR: dir, FILO_UNIT_TETTO_FERMO_MS: '8000' },
      timeout: 100_000,
    });
    const uscita = `${r.stdout}\n${r.stderr}`;
    for (let i = 1; i <= 4; i++) expect(uscita, uscita).toMatch(new RegExp(`^ok \\d+ - sano che avanza ${i}$`, 'm'));
    expect(uscita).toMatch(/^ok \d+ - sano in fondo$/m);
    expect(uscita).not.toMatch(/ROSSO: [^\n]*c3\.test\.mjs/);
    expect(uscita).toMatch(/ROSSO: [^\n]*c1\.test\.mjs/);
  } finally {
    togliCartella(dir);
  }
});
