// La prova a fumo fallisce se il tasto destro non apre il menu (#1052.3): il verdetto, e lo script che lo applica.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { problemaDelMenu } = createRequire(import.meta.url)('../../src/main/provaAFumo.js');

test('menu aperto con le sue voci, nello strato o nella pagina: nessun problema', () => {
  assert.equal(problemaDelMenu({ menu: { aperto: true, dove: 'documento', pannelli: 1, voci: 7 } }), null);
  assert.equal(problemaDelMenu({ menu: { aperto: true, dove: 'strato', pannelli: 1, voci: 3 } }), null);
});

test('menu che non si apre, vuoto o diagnosi mai arrivata: un motivo che lo dice', () => {
  assert.match(problemaDelMenu({ menu: { aperto: false, motivo: 'nessun menu in 5 s' } }), /non ha aperto il menu: nessun menu in 5 s/);
  assert.match(problemaDelMenu({ menu: { aperto: true, dove: 'strato', pannelli: 1, voci: 0 } }), /senza voci/);
  assert.match(problemaDelMenu({ tabs: {} }), /diagnosi del menu non è arrivata/);
  assert.match(problemaDelMenu(null), /diagnosi del menu non è arrivata/);
});

test('tests/smoke.mjs esce 1 quando il verdetto del menu dice un problema', () => {
  const src = readFileSync(resolve(ROOT, 'tests', 'smoke.mjs'), 'utf8');
  const i = src.indexOf('problemaDelMenu(finale)');
  assert.ok(i > 0, 'lo script chiede il verdetto sul sentinel finale');
  assert.match(src.slice(i, i + 400), /if \(problemaMenu\) \{[\s\S]*?process\.exit\(1\)/);
  assert.ok(i < src.indexOf("console.log('[smoke] OK"), 'prima di dire OK');
});
