// Sentinella: i depositi git delle prove non firmano, da qualunque porta partano (#2990, #2996). La regola sta in
// scripts/lib/git-senza-firma.cjs; qui le porte che la usano: lanciatore degli unit, prova dei test nuovi, Playwright,
// un file di prova corso da solo con `node --test` (#3004).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { senzaFirma, VOCI_SENZA_FIRMA } from '../../scripts/lib/git-senza-firma.cjs';
import { ambientePerITest } from '../../scripts/run-unit-tests.mjs';
import { corriFile } from '../../scripts/lib/prova-test-nuovi.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const vociDi = (env) => Array.from({ length: Number(env.GIT_CONFIG_COUNT || 0) }, (_, i) => [env[`GIT_CONFIG_KEY_${i}`], env[`GIT_CONFIG_VALUE_${i}`]]);
const ultimaPer = (env, chiave) => vociDi(env).filter(([k]) => k.toLowerCase() === chiave).pop()?.[1];
const firmaSpenta = (env) => VOCI_SENZA_FIRMA.every(([k, v]) => ultimaPer(env, k) === v);

/** L'ambiente della macchina senza le voci GIT_CONFIG_* che il lanciatore di questo file ha già messo. */
function macchinaPulita(globale) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^GIT_CONFIG_(COUNT|KEY_\d+|VALUE_\d+)$/.test(k)) env[k] = v;
  return { ...env, GIT_CONFIG_GLOBAL: globale, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };
}

test('senzaFirma: le voci vanno in coda, quelle che c\'erano restano, e un secondo passaggio non allunga niente', () => {
  const base = { PATH: '/bin', GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'http.proxy', GIT_CONFIG_VALUE_0: 'x', GIT_CONFIG_KEY_1: 'commit.gpgsign', GIT_CONFIG_VALUE_1: 'true' };
  const env = senzaFirma(base);
  assert.deepEqual(vociDi(env), [['http.proxy', 'x'], ['commit.gpgsign', 'true'], ['commit.gpgsign', 'false'], ['tag.gpgsign', 'false']]);
  assert.equal(env.PATH, '/bin');
  assert.equal(base.GIT_CONFIG_COUNT, '2', 'l\'ambiente di partenza non si tocca');
  assert.deepEqual(senzaFirma(env), env);
  assert.deepEqual(vociDi(senzaFirma({})), VOCI_SENZA_FIRMA.map((v) => [...v]));
  const maiuscole = senzaFirma({ GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'commit.gpgSign', GIT_CONFIG_VALUE_0: 'false' });
  assert.deepEqual(vociDi(maiuscole), [['commit.gpgSign', 'false'], ['tag.gpgsign', 'false']], 'le chiavi di git non distinguono maiuscole');
  assert.deepEqual(senzaFirma({ GIT_CONFIG_COUNT: 'due' }), { GIT_CONFIG_COUNT: 'due' }, 'un conto illeggibile resta il guasto che è');
});

test('#2990 deposito usa-e-getta con la firma della macchina rotta: dal lanciatore degli unit il commit riesce', (t) => {
  const casa = cartellaTemporanea('filo-senza-firma-');
  t.after(() => togliCartella(casa));
  const globale = join(casa, 'gitconfig');
  writeFileSync(globale, '', 'utf8');
  const repo = join(casa, 'repo');
  const macchina = macchinaPulita(globale);
  const git = (args, env) => spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' });
  assert.equal(spawnSync('git', ['init', '-q', repo], { env: macchina, encoding: 'utf8' }).status, 0);
  // La firma come nel contenitore delle routine (ssh, programma esterno), con un programma che non risponde.
  for (const [k, v] of [['user.email', 't@t'], ['user.name', 't'], ['commit.gpgsign', 'true'], ['tag.gpgsign', 'true'],
    ['gpg.format', 'ssh'], ['user.signingkey', join(casa, 'chiave.pub')], ['gpg.ssh.program', join(casa, 'firma-che-non-risponde')]]) {
    assert.equal(git(['config', k, v], macchina).status, 0);
  }
  writeFileSync(join(repo, 'a.txt'), 'a', 'utf8');
  assert.equal(git(['add', '-A'], macchina).status, 0);
  const rotto = git(['commit', '-q', '-m', 'a'], macchina);
  assert.notEqual(rotto.status, 0, 'la condizione del difetto: con la firma della macchina il commit fallisce');

  const env = ambientePerITest(macchina, casa);
  const r = git(['commit', '-q', '-m', 'a'], env);
  assert.equal(r.status, 0, `dal lanciatore degli unit il commit deve riuscire: ${r.stderr}`);
  const tag = git(['tag', '-a', 'v1', '-m', 'v1'], env);
  assert.equal(tag.status, 0, `anche un tag annotato: ${tag.stderr}`);
  assert.equal(git(['rev-list', '--count', 'HEAD'], env).stdout.trim(), '1');
});

test('#2990 la prova dei test nuovi corre unit e spec senza firma', () => {
  const visti = [];
  const lancia = (cmd, args, opz) => { visti.push(opz.env); return { status: 0, stdout: 'TAP version 13\n' }; };
  const env = { PATH: process.env.PATH, NODE_TEST_CONTEXT: 'child' };
  corriFile(REPO, { tipo: 'unit', file: 'tests/unit/x.test.mjs' }, { lancia, env });
  corriFile(REPO, { tipo: 'spec', file: 'tests/x.spec.mjs' }, { lancia, env, prepara: (cmd, args) => ({ ok: true, cmd, args, env: { PATH: '/bin' } }) });
  assert.equal(visti.length, 2);
  for (const e of visti) assert.ok(firmaSpenta(e), JSON.stringify(vociDi(e)));
});

/** Le voci GIT_CONFIG_* che un processo nuovo ha dopo aver importato `modulo`, partito dalla macchina pulita. */
function vociDopoImport(casa, modulo) {
  const codice = `await import(${JSON.stringify(pathToFileURL(join(REPO, ...modulo)).href)});
const n = Number(process.env.GIT_CONFIG_COUNT || 0);
console.log(JSON.stringify(Array.from({ length: n }, (_, i) => [process.env['GIT_CONFIG_KEY_' + i], process.env['GIT_CONFIG_VALUE_' + i]])));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codice], { cwd: REPO, env: macchinaPulita(join(casa, 'nessuna')), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const voci = JSON.parse(r.stdout.trim().split('\n').pop());
  const env = { GIT_CONFIG_COUNT: String(voci.length) };
  voci.forEach(([k, v], i) => { env[`GIT_CONFIG_KEY_${i}`] = k; env[`GIT_CONFIG_VALUE_${i}`] = v; });
  return { env, uscita: r.stdout };
}

test('#2990 Playwright: la config spegne la firma nell\'ambiente che i suoi lavoratori ereditano', (t) => {
  const casa = cartellaTemporanea('filo-senza-firma-pw-');
  t.after(() => togliCartella(casa));
  const { env, uscita } = vociDopoImport(casa, ['playwright.config.js']);
  assert.ok(firmaSpenta(env), uscita);
});

// Con la firma rotta, routineChannelRilascio corso da solo restava appeso invece di finire: il lanciatore la spegneva,
// il file da solo no.
test('#3004 un file di prova corso da solo con node --test: l\'aiuto che toglie la sessione spegne anche la firma', (t) => {
  const casa = cartellaTemporanea('filo-senza-firma-diretto-');
  t.after(() => togliCartella(casa));
  const { env, uscita } = vociDopoImport(casa, ['tests', 'helpers', 'senzaSessione.mjs']);
  assert.ok(firmaSpenta(env), uscita);
});
