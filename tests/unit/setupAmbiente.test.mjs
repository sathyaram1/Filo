// Il setup dei ruoli che guidano un giro sta in un posto solo, prende i pacchetti dalla cache che l'ambiente cloud ha
// già riempito, e installa Electron nel progetto, non nella copia degli strumenti (#2127).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { espandiInclusioni } from '../../scripts/lib/role-text.mjs';
import { absolutizeRecipe } from '../../scripts/lib/tools-pin.mjs';
import { ARGOMENTI_NPM_CI } from '../../scripts/lib/clone-worker.mjs';

const RUOLI = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'routines', 'roles');
const leggi = (f) => readFileSync(join(RUOLI, f), 'utf8');

test('orchestratore e sessione di un feedback fanno il setup dal pezzo comune, che nessuno dei due ricopia', () => {
  for (const f of ['orchestrator.md', 'sessione.md']) {
    const grezzo = leggi(f);
    assert.match(grezzo, /<!--\s*includi:\s*_setup-ambiente\.md\s*-->/, `${f}: il setup si richiama, non si scrive`);
    assert.doesNotMatch(grezzo, /npm (ci|install)|ensure-electron/, `${f}: un comando del setup scritto fuori dal pezzo comune`);
  }
});

test('il setup usa lo stesso npm ci dell\'installazione nel clone, con la cache di npm', () => {
  const setup = leggi('_setup-ambiente.md').replace(/\s+/g, ' ');
  assert.ok(ARGOMENTI_NPM_CI.includes('--prefer-offline'));
  assert.ok(setup.includes(`npm ${ARGOMENTI_NPM_CI.join(' ')}`), setup);
});

test('stampato dal preflight, ensure-electron resta quello del progetto: dalla copia degli strumenti non troverebbe node_modules', () => {
  const t = absolutizeRecipe(espandiInclusioni(leggi('orchestrator.md'), RUOLI), '/tmp/strumenti-finti', '/home/progetto');
  const riga = t.split('\n').find((l) => l.includes('npm ci --prefer-offline'));
  assert.ok(riga, 'la riga del setup c\'è');
  assert.match(riga, /&& node \.\/scripts\/ensure-electron\.mjs &&/);
  assert.doesNotMatch(riga, /strumenti-finti/);
});
