// Il repo del lavoro si chiede a una regola sola, repoDelLavoro (scripts/lib/tools-pin.mjs): una copia scritta a mano in
// uno strumento resta indietro quando la regola cambia (#2917.1).
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { repoDelLavoro } from '../../scripts/lib/tools-pin.mjs';

const REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');

function copiaFissata(clone) {
  const copia = cartellaTemporanea('filo-copia-');
  writeFileSync(join(copia, '.filo-repo-root'), `${clone}\n`, 'utf8');
  return copia;
}

test('la variabile esplicita vince sul clone della copia', () => {
  const clone = cartellaTemporanea('filo-clone-');
  const altro = cartellaTemporanea('filo-altro-');
  assert.equal(repoDelLavoro({ env: { FILO_REPO_ROOT: altro }, toolsRoot: copiaFissata(clone) }), resolve(altro));
});

test('dalla radice degli strumenti fissata il repo è il clone che ricorda, anche spostata con la variabile', () => {
  const clone = cartellaTemporanea('filo-clone-');
  assert.equal(repoDelLavoro({ env: {}, toolsRoot: copiaFissata(clone) }), resolve(clone));
});

test('senza variabile né copia fissata il repo è la cartella degli strumenti che girano', () => {
  assert.equal(repoDelLavoro({ env: {}, toolsRoot: cartellaTemporanea('filo-non-fissata-') }), REPO);
  const sparito = cartellaTemporanea('filo-clone-sparito-');
  const copia = copiaFissata(join(sparito, 'non-esiste'));
  assert.equal(repoDelLavoro({ env: {}, toolsRoot: copia }), REPO);
});

// Le due librerie delle credenziali cercano il progetto accanto al loro file e non sentono la variabile: i ripieghi per
// la chiave dell'owner non devono seguire un repo finto dei test.
const ECCEZIONI = new Set(['scripts/lib/tools-pin.mjs', 'scripts/lib/firestore-auth.mjs', 'scripts/lib/decrypt-feedback-fields.mjs']);
const COPIE = [
  /process\.env\.FILO_REPO_ROOT\s*\?\s*resolve\(\s*process\.env\.FILO_REPO_ROOT\s*\)\s*:\s*(?!'')/,
  /pinnedRepoRoot\([^)]*\)\s*\|\|/,
];

function moduli(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules') continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...moduli(p));
    else if (/\.(mjs|cjs|js)$/.test(e.name)) out.push(p);
  }
  return out;
}

test('nessuno strumento riscrive la regola: la chiede a repoDelLavoro', () => {
  const copie = moduli(join(REPO, 'scripts'))
    .map((p) => relative(REPO, p).split('\\').join('/'))
    .filter((p) => !ECCEZIONI.has(p))
    .filter((p) => { const t = readFileSync(join(REPO, p), 'utf8'); return COPIE.some((re) => re.test(t)); });
  assert.deepEqual(copie, [], `regola del repo del lavoro scritta a mano in: ${copie.join(', ')}`);
});

test('la sentinella riconosce le forme a mano della regola', () => {
  const dir = cartellaTemporanea('filo-forme-');
  mkdirSync(join(dir, 'x'), { recursive: true });
  const forme = [
    "const ROOT = process.env.FILO_REPO_ROOT ? resolve(process.env.FILO_ROOT) : (pinnedRepoRoot() || QUI);",
    "const ROOT = process.env.FILO_REPO_ROOT\n  ? resolve(process.env.FILO_REPO_ROOT)\n  : (pinnedRepoRoot() || resolve(__dirname, '..'));",
    "const ROOT = pinnedRepoRoot(QUI) || QUI;",
  ];
  for (const f of forme) assert.ok(COPIE.some((re) => re.test(f)), f);
  assert.ok(!COPIE.some((re) => re.test("absolutizeOutput(process.env.FILO_REPO_ROOT ? resolve(process.env.FILO_REPO_ROOT) : '');")));
});
