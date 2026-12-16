// Verifica #1866 giro 3, rilievo 1: «nessun file è finito per un tetto» non vuol dire che un file sano sia fermo. Con
// più appesi davanti ai sani i sani in coda non partono mai, e un sano che avanza si chiude insieme agli appesi.

import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const APPESO = (n) => `import { test } from 'node:test';\ntest('prima ${n}', () => {});\n`
  + `test('appesa ${n}', async () => { setInterval(() => {}, 1000); await new Promise(() => {}); });\n`;
const SANO = (n) => `import { test } from 'node:test';\ntest('sana ${n}', () => new Promise((ok) => setTimeout(ok, 200)));\n`;

function corsa(dir, concorrenza, tetto) {
  const env = { ...process.env, FILO_UNIT_DIR: dir, FILO_UNIT_TETTO_FERMO_MS: String(tetto) };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ['scripts/run-unit-tests.mjs', `--test-concurrency=${concorrenza}`], {
    cwd: ROOT, encoding: 'utf8', env, timeout: 150_000,
  });
  return `${r.stdout}\n${r.stderr}`;
}

test('r1 quattro appesi davanti a due sani, due alla volta: i sani girano e la corsa non si chiude intera', async () => {
  test.setTimeout(180_000);
  const dir = cartellaTemporanea('filo-1866-g3-r1-coda-');
  try {
    for (const n of ['a', 'b', 'c', 'd']) writeFileSync(join(dir, `${n}-appeso.test.mjs`), APPESO(n));
    for (const n of ['e', 'f']) writeFileSync(join(dir, `${n}-sano.test.mjs`), SANO(n));
    const uscita = corsa(dir, 2, 4000);
    expect(uscita, uscita).toMatch(/^ok \d+ - sana e$/m);
    expect(uscita, uscita).toMatch(/^ok \d+ - sana f$/m);
    expect(uscita, 'la riprova dei rossi su Windows salta se la corsa risulta chiusa intera').not.toMatch(/la corsa è stata chiusa/);
  } finally {
    togliCartella(dir);
  }
});

test('r1 un file sano che avanza più a lungo del tetto non si chiude insieme agli appesi', async () => {
  test.setTimeout(180_000);
  const dir = cartellaTemporanea('filo-1866-g3-r1-lungo-');
  try {
    writeFileSync(join(dir, 'c1.test.mjs'), APPESO(1));
    writeFileSync(join(dir, 'c2.test.mjs'), APPESO(2));
    writeFileSync(join(dir, 'c3.test.mjs'), "import { test } from 'node:test';\n"
      + "for (let i = 1; i <= 4; i++) test(`sano che avanza ${i}`, () => new Promise((ok) => setTimeout(ok, 3000)));\n");
    writeFileSync(join(dir, 'c4.test.mjs'), SANO('in fondo'));
    const uscita = corsa(dir, 3, 8000);
    for (let i = 1; i <= 4; i++) expect(uscita, uscita).toMatch(new RegExp(`^ok \\d+ - sano che avanza ${i}$`, 'm'));
    expect(uscita, uscita).not.toMatch(/ROSSO: [^\n]*c3\.test\.mjs/);
    expect(uscita, uscita).toMatch(/ROSSO: [^\n]*c1\.test\.mjs/);
  } finally {
    togliCartella(dir);
  }
});
