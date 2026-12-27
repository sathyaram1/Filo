// `npm run finish` vero sul PC dell'owner (#1497.3, D-185), in un repo usa-e-getta con origin: una prova arrivata da
// main e non toccata dal ramo non gira qui, dove ci sono le credenziali. Le regole stanno in scripts/lib/unit-sul-pc.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SERVONO = ['scripts', 'src/shared', 'src/main/auth', 'src/main/services/mergeApprovalSignal.js'];

function repoFinto({ conSpec = false, conAndroid = false, rosso = false } = {}) {
  const casa = cartellaTemporanea('filo-1497-');
  const segnoSpec = join(casa, 'spec-di-main-eseguito');
  const origin = join(casa, 'origin.git');
  const lavoro = join(casa, 'lavoro');
  const senzaHook = join(casa, 'nessun-hook');
  const segno = join(casa, 'eseguito-da-main');
  mkdirSync(senzaHook);
  execFileSync('git', ['init', '-q', '--bare', '--initial-branch=main', origin]);
  const tracciati = execFileSync('git', ['ls-files', '-z', '--', ...SERVONO], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const f of tracciati.filter((x) => existsSync(join(ROOT, x)))) {
    mkdirSync(dirname(join(lavoro, f)), { recursive: true });
    copyFileSync(join(ROOT, f), join(lavoro, f));
  }
  const scrivi = (file, testo) => { mkdirSync(dirname(join(lavoro, file)), { recursive: true }); writeFileSync(join(lavoro, file), testo, 'utf8'); };
  scrivi('package.json', JSON.stringify({ name: 'finto', version: '0.0.1', private: true, scripts: { 'test:unit': 'node scripts/run-unit-tests.mjs' } }));
  scrivi('.gitignore', 'node_modules\n.claude\n');
  scrivi('tests/unit/base.test.mjs', "import { test } from 'node:test';\ntest('base', () => {});\n");
  if (conSpec) scrivi('src/pages/options/options.js', 'export const x = 1;\n');
  const segnoAndroid = join(casa, 'android-partito');
  if (conAndroid) scrivi('scripts/android.mjs', `import { writeFileSync } from 'node:fs';\nwriteFileSync(${JSON.stringify(segnoAndroid)}, 'partito');\n`);
  const git = (...a) => execFileSync('git', a, { cwd: lavoro, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '--initial-branch=main');
  for (const [k, v] of [['user.email', 't@t'], ['user.name', 't'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false'], ['core.hooksPath', senzaHook]]) git('config', k, v);
  git('remote', 'add', 'origin', origin);
  git('add', '-A');
  git('commit', '-qm', 'base');
  git('push', '-q', 'origin', 'main');
  const commit = (msg) => { git('add', '-A'); git('commit', '-qm', msg); return git('rev-parse', 'HEAD'); };

  // Un lavoro fidato porta su main una prova nuova; il ramo dell'owner nasce dopo e cambia solo la sua.
  scrivi('tests/unit/da-main.test.mjs', "import { test } from 'node:test';\nimport { writeFileSync } from 'node:fs';\n"
    + `test('arrivata da main', () => writeFileSync(${JSON.stringify(segno)}, 'eseguita'));\n`);
  // #1737: e uno spec dell'area delle opzioni, che il ramo dell'owner tocca.
  if (conSpec) {
    scrivi('tests/options-da-main.spec.mjs', "import { test } from '@playwright/test';\nimport { writeFileSync } from 'node:fs';\n"
      + `test('arrivato da main', () => writeFileSync(${JSON.stringify(segnoSpec)}, 'eseguito'));\n`);
  }
  commit('main: una prova nuova da un lavoro fidato');
  git('push', '-q', 'origin', 'main');
  git('checkout', '-q', '-b', 'claude/owner');
  scrivi('tests/unit/del-ramo.test.mjs', `import { test } from 'node:test';\ntest('del ramo', () => { if (${rosso}) throw new Error('rotto'); });\n`);
  if (conSpec) scrivi('src/pages/options/options.js', 'export const x = 2;\n');
  if (conAndroid) scrivi('android/app/Prova.kt', 'fun prova() = 1\n');
  const punta = commit('il ramo dell\'owner');
  return { casa, lavoro, scrivi, segno, segnoSpec, segnoAndroid, punta };
}

function finish(r, ...argomenti) {
  const env = { ...process.env, FILO_ROUTINE_API: 'http://127.0.0.1:9', FILO_UNIT_LONTANE: '1' };
  for (const k of Object.keys(env)) {
    if (k === 'NODE_TEST_CONTEXT' || k === 'INIT_CWD' || /^npm_/i.test(k)) delete env[k];
  }
  for (const k of ['FILO_ADMIN_REFRESH_TOKEN', 'FILO_SA_KEY', 'GOOGLE_APPLICATION_CREDENTIALS']) delete env[k];
  const p = spawnSync(process.execPath, [join('scripts', 'finish-local.mjs'), ...argomenti], { cwd: r.lavoro, env, encoding: 'utf8', windowsHide: true });
  return { status: p.status, out: `${p.stdout}${p.stderr}` };
}

test('finish sul PC dell\'owner: la prova arrivata da main non gira qui, quella del ramo sì, e i controlli passano', () => {
  const r = repoFinto();
  try {
    const c = finish(r, '--check');
    assert.equal(c.status, 0, c.out);
    assert.ok(!existsSync(r.segno), `la prova arrivata da main è girata sul PC:\n${c.out}`);
    assert.match(c.out, /ok \d+ - del ramo/, 'quella del ramo gira qui');
    assert.match(c.out, /Sul tuo PC giro solo gli unit che il ramo cambia \(1 di 3\)/);
    assert.match(c.out, /Controlli passati/);
  } finally {
    togliCartella(r.casa);
  }
});

// #3121: lì l'SDK non c'è, e prepararlo scarica due gigabyte.
test('finish sul PC dell\'owner: un ramo che tocca Android non fa partire le sue prove, e lo dice', () => {
  const r = repoFinto({ conAndroid: true });
  try {
    const c = finish(r, '--check');
    assert.equal(c.status, 0, c.out);
    assert.ok(!existsSync(r.segnoAndroid), `le prove Android sono partite sul PC:\n${c.out}`);
    assert.match(c.out, /Il ramo tocca android\/: sul tuo PC le prove Android non le giro/);
    assert.doesNotMatch(c.out, /Durata prevista: [^\n]*Android/);
  } finally {
    togliCartella(r.casa);
  }
});

test('finish sul PC dell\'owner: un unit rosso del ramo ferma, senza provare la fusione con main qui', () => {
  const r = repoFinto({ rosso: true });
  try {
    const c = finish(r, '--check');
    assert.equal(c.status, 1, c.out);
    assert.ok(!existsSync(r.segno), c.out);
    assert.match(c.out, /Controlli di logica rossi: rossi quelli che il ramo cambia/);
    assert.doesNotMatch(c.out, /Controlli passati|Unit sul risultato della fusione/);
  } finally {
    togliCartella(r.casa);
  }
});

test('finish: la domanda di un rilievo corretto con la consigliata non resta muta; finché il lavoro non è fuso dice come aprirla (#1202.4)', () => {
  const r = repoFinto();
  const corretto = { level: 2, sede: 'i', decision: true, inCorrezione: true, text: 'A o B?', domanda: { titolo: 'A o B?', opzioni: [] } };
  r.scrivi('.claude/verify-local.json', JSON.stringify({ 'claude/owner': { verdict: 'pass', sha: r.punta, feedbackId: 'finto', feedbackNum: 1497, derived: [corretto] } }));
  try {
    const f = finish(r);
    assert.notEqual(f.status, 0, f.out);
    assert.match(f.out, /Chiedo al server di fondere[\s\S]*Una domanda per l'owner aspetta: a lavoro tutto su main, da questa cartella, node scripts\/verify-local\.mjs domande/);
  } finally {
    togliCartella(r.casa);
  }
});

// #1737 giro 1: gli spec scelti per area sono prove anche loro.
test('finish sul PC dell\'owner: uno spec arrivato da main nell\'area che il ramo tocca non gira qui', () => {
  const r = repoFinto({ conSpec: true });
  try {
    const c = finish(r, '--check');
    assert.equal(c.status, 0, c.out);
    assert.ok(!existsSync(r.segnoSpec), `lo spec arrivato da main è girato sul PC:\n${c.out}`);
    assert.match(c.out, /Spec delle aree toccate che il ramo non cambia \(1\)/);
  } finally {
    togliCartella(r.casa);
  }
});
