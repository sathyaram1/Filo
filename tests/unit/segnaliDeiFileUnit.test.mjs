// I segnali con cui un file di prova dice di aver finito valgono solo dal file che il lanciatore ha avviato (#1866): una
// prova che rilancia file veri col suo ambiente non chiude quelli della corsa. La regola sta in scripts/run-unit-tests.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import { REPO_ROOT } from '../../scripts/run-unit-tests.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';

const LANCIATORE = join(REPO_ROOT, 'scripts', 'run-unit-tests.mjs');
const PRECARICATO = pathToFileURL(join(REPO_ROOT, 'scripts', 'lib', 'prove-finite-unit.mjs')).href;

test('un file rilanciato da un\'altra prova, col suo ambiente, non chiude lo stesso file nella corsa', () => {
  const dir = cartellaTemporanea('filo-segnali-rilanciati-');
  try {
    const margine = 1000;
    const vero = join(dir, 'a-vero.test.mjs');
    // Importa il precaricato come fa la sentinella del lanciatore: rilanciato da fuori, scrive anche lui i suoi segnali.
    writeFileSync(vero, `import { test } from 'node:test';\nimport ${JSON.stringify(PRECARICATO)};\n`
      + `const attesa = process.env.FILO_RILANCIATO ? 0 : ${5 * margine};\n`
      + "test('lunga del file vero', () => new Promise((ok) => setTimeout(ok, attesa)));\n");
    // Come proveDaSoleInSessione: un node --test sui file veri, con l'ambiente di chi lo lancia.
    writeFileSync(join(dir, 'b-rilancia.test.mjs'), "import { test } from 'node:test';\nimport { spawnSync } from 'node:child_process';\n"
      + "test('rilancia il file vero', () => {\n"
      + "  const { NODE_TEST_CONTEXT: _c, ...env } = process.env;\n"
      + `  const r = spawnSync(process.execPath, ['--test', ${JSON.stringify(vero)}], { env: { ...env, FILO_RILANCIATO: '1' }, encoding: 'utf8' });\n`
      + "  if (r.status !== 0) throw new Error(r.stdout + r.stderr);\n});\n");
    const env = { ...process.env, FILO_UNIT_DIR: dir, FILO_UNIT_TETTO_FERMO_MS: '30000', FILO_UNIT_MARGINE_FINITE_MS: String(margine) };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, [LANCIATORE, '--test-concurrency=2'], { env, cwd: REPO_ROOT, encoding: 'utf8', timeout: TETTO_ATTESA_MS });
    const uscita = `${r.stdout}\n${r.stderr}`;
    assert.notEqual(r.error?.code, 'ETIMEDOUT', 'la corsa è rimasta appesa');
    assert.match(r.stdout, /^ok \d+ - rilancia il file vero$/m, uscita);
    assert.match(r.stdout, /^ok \d+ - lunga del file vero$/m, `il file vero è stato chiuso coi segnali dell'altro:\n${uscita}`);
    assert.doesNotMatch(r.stdout, /ROSSO/, uscita);
    assert.equal(r.status, 0, uscita);
  } finally {
    togliCartella(dir);
  }
});
