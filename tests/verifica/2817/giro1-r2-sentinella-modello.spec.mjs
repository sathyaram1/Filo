// Verifica #2817.1, giro 1: la sentinella che vieta le copie della regola «questo percorso sta dentro questa cartella»
// riconosce il confronto del prefisso scritto con «+», non quello scritto con una stringa modello (`${cartella}${sep}`).
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r2 una copia della regola scritta con la stringa modello fa diventare rossa la sentinella', async () => {
  const copia = join(ROOT, 'src', 'main', 'services', 'zzVerifica2817Copia.js');
  writeFileSync(copia, "'use strict';\nconst path = require('node:path');\n"
    + 'module.exports = (cartella, p) => p === cartella || p.startsWith(`${cartella}${path.sep}`);\n');
  try {
    const r = spawnSync(process.execPath, ['--test', join(ROOT, 'tests', 'unit', 'dentroCartella.test.mjs')], { cwd: ROOT, encoding: 'utf8' });
    expect(r.status, 'la sentinella non ha visto la copia').not.toBe(0);
    expect(r.stdout).toContain('zzVerifica2817Copia.js');
  } finally {
    rmSync(copia, { force: true });
  }
});
