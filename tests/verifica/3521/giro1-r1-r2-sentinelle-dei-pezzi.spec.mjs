// Verifica #3521: un guasto messo apposta in una copia del progetto deve far diventare rossa almeno una prova senza finestra.
import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

// Le prove unitarie che nominano `cosa`, corse su una copia col guasto e su una senza: quelle rosse solo col guasto.
function rosseColGuasto(cosa, file, guasta) {
  const dir = cartellaTemporanea('verifica-3521-');
  try {
    for (const d of ['src', 'scripts', 'patterns', 'docs', 'site', 'routines', 'assets', 'tests/helpers', 'tests/unit', 'tests/fixtures', 'tests/agent']) {
      try { cpSync(join(ROOT, d), join(dir, d), { recursive: true }); } catch (_) { mkdirSync(join(dir, d), { recursive: true }); }
    }
    for (const f of readdirSync(ROOT, { withFileTypes: true })) if (f.isFile()) cpSync(join(ROOT, f.name), join(dir, f.name));
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'), 'junction');
    const prove = readdirSync(join(dir, 'tests', 'unit')).filter((f) => f.endsWith('.test.mjs')
      && cosa.test(readFileSync(join(dir, 'tests', 'unit', f), 'utf8'))).map((f) => `tests/unit/${f}`);
    expect(prove.length).toBeGreaterThan(2);
    const corri = () => {
      const env = { ...process.env };
      delete env.NODE_TEST_CONTEXT;
      const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...prove], { cwd: dir, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
      expect(r.stdout).toContain('# pass');
      return new Set([...r.stdout.matchAll(/^ *not ok \d+ - (.*)$/gm)].map((m) => m[1]));
    };
    const prima = corri();
    const testo = readFileSync(join(dir, file), 'utf8');
    const rotto = guasta(testo);
    expect(rotto, 'il guasto si applica').not.toBe(testo);
    writeFileSync(join(dir, file), rotto);
    return [...corri()].filter((t) => !prima.has(t));
  } finally { togliCartella(dir); }
}

test('r1 un pezzo del registro delle azioni tolto dalla pagina della home fa diventare rossa una prova', () => {
  test.setTimeout(240_000);
  const rosse = rosseColGuasto(/dashboard\.html|sorgenteLivelli/, 'src/pages/dashboard/dashboard.html', (s) => s.replace(/.*actionLevelsTempo\.js.*\n/, ''));
  expect(rosse.length, 'la home senza un pezzo del registro passa tutte le prove senza finestra').toBeGreaterThan(0);
});

test('r2 i pezzi del registro delle azioni fuori dalle zone delicate fanno diventare rossa una prova', () => {
  test.setTimeout(240_000);
  const rosse = rosseColGuasto(/consegna\.js|sorgenteLivelli/, 'src/shared/consegna.js', (s) => s.replace("'actionLevels\\\\w*'", "'actionLevels'"));
  expect(rosse.length, 'un pezzo del registro non conta più fra le conferme e nessuna prova se ne accorge').toBeGreaterThan(0);
});
