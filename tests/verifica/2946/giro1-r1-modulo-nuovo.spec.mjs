// Verifica #2946 giro 1: un ramo col lavoro nel codice dell'app che aggiunge anche un aiutante di prova (o una funzione
// nuova in uno che c'è) usato dal caso nuovo. Il caso che non prova il lavoro deve restare «verde anche senza il lavoro».
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { provaTestNuovi, testoDellaProva } from '../../../scripts/lib/prova-test-nuovi.mjs';

function ramo(aiutante) {
  const root = cartellaTemporanea('filo-verifica-2946-');
  const g = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const scrivi = (f, t) => { mkdirSync(join(root, f, '..'), { recursive: true }); writeFileSync(join(root, f), t); };
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 'prova@example.invalid');
  g('config', 'user.name', 'prova');
  g('config', 'core.hooksPath', join(root, '.git', 'nessun-gancio'));
  scrivi('src/somma.mjs', 'export const somma = (a, b) => a - b;\n');
  scrivi('tests/helpers/conta.mjs', 'export const uno = 1;\n');
  g('add', '-A'); g('commit', '-qm', 'base');
  const base = g('rev-parse', 'HEAD');
  g('checkout', '-qb', 'lavoro');
  scrivi('src/somma.mjs', 'export const somma = (a, b) => a + b;\n');
  let importa;
  if (aiutante === 'nuovo') { scrivi('tests/helpers/numeri.mjs', 'export const due = 2;\n'); importa = "import { due } from '../helpers/numeri.mjs';"; }
  else { scrivi('tests/helpers/conta.mjs', 'export const uno = 1;\nexport const due = 2;\n'); importa = "import { due } from '../helpers/conta.mjs';"; }
  scrivi('tests/unit/somma.test.mjs', [
    "import { test } from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { somma } from '../../src/somma.mjs';",
    importa,
    "test('somma due numeri', () => { assert.equal(somma(2, 3), 5); });",
    "test('un caso che non prova la somma', () => { assert.equal(due, 2); });",
    '',
  ].join('\n'));
  g('add', '-A'); g('commit', '-qm', 'lavoro');
  return { root, base, head: g('rev-parse', 'HEAD') };
}

for (const aiutante of ['nuovo', 'cambiato']) {
  test(`r1 aiutante di prova ${aiutante}: il caso che non prova il lavoro esce verde anche senza`, () => {
    const { root, base, head } = ramo(aiutante);
    try {
      const p = provaTestNuovi({ root, base, head });
      const caso = p.casi.find((c) => c.caso === 'un caso che non prova la somma');
      expect(caso && caso.senza, testoDellaProva(p)).toBe('verde');
      expect(testoDellaProva(p)).toMatch(/un caso che non prova la somma: .*VERDE ANCHE SENZA IL LAVORO/);
    } finally { togliCartella(root); }
  });
}
