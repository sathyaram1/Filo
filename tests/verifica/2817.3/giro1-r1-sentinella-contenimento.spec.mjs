// Verifica #2817.3, giro 1, rilievo 1: una copia nuova della regola «questo percorso sta dentro questa cartella»,
// scritta col «+» in una delle forme più comuni, deve far diventare rossa la sentinella. Si rifà il passo della
// segnalazione in una copia isolata del repo (la sentinella, il modulo della regola e un modulo nuovo del main).
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const ROOT = resolve(process.cwd());

function sentinellaCon(nome, sorgente) {
  const base = join(cartellaTemporanea(), `filo-sentinella-${process.pid}-${nome}`);
  rmSync(base, { recursive: true, force: true });
  mkdirSync(join(base, 'tests', 'unit'), { recursive: true });
  mkdirSync(join(base, 'src', 'main', 'services'), { recursive: true });
  copyFileSync(join(ROOT, 'tests', 'unit', 'dentroCartella.test.mjs'), join(base, 'tests', 'unit', 'dentroCartella.test.mjs'));
  copyFileSync(join(ROOT, 'src', 'main', 'services', 'dentroCartella.js'), join(base, 'src', 'main', 'services', 'dentroCartella.js'));
  writeFileSync(join(base, 'src', 'main', 'services', 'copiaNuova.js'), sorgente);
  try {
    return spawnSync(process.execPath, ['--test', join(base, 'tests', 'unit', 'dentroCartella.test.mjs')], { encoding: 'utf8' }).status;
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

const COPIE = {
  'la cartella risolta più il separatore': "const path = require('node:path');\nmodule.exports = (c, p) => path.resolve(p).startsWith(path.resolve(c) + path.sep);\n",
  'il confronto senza maiuscole, col più': "const path = require('node:path');\nmodule.exports = (c, p) => p.toLowerCase().startsWith(c.toLowerCase() + path.sep);\n",
};

for (const [nome, sorgente] of Object.entries(COPIE)) {
  test(`r1 una copia della regola scritta con ${nome} fa diventare rossa la sentinella`, () => {
    expect(sentinellaCon(nome.replace(/\W+/g, '-'), sorgente)).not.toBe(0);
  });
}

test('controllo: senza copie la sentinella isolata è verde, con la copia più semplice è rossa', () => {
  expect(sentinellaCon('vuota', 'module.exports = 1;\n')).toBe(0);
  expect(sentinellaCon('semplice', "const path = require('node:path');\nmodule.exports = (c, p) => p.startsWith(c + path.sep);\n")).not.toBe(0);
});
