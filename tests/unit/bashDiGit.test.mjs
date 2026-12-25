// Sentinella: su Windows «bash», nelle prove, è quella di Git e non quella di WSL (#1326). La regola sta in
// scripts/lib/git-senza-firma.cjs; qui le porte degli unit che la usano: lanciatore, prova dei test nuovi, `node --test`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { conBashDiGit } from '../../scripts/lib/git-senza-firma.cjs';
import { corriFile } from '../../scripts/lib/prova-test-nuovi.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BIN = 'C:\\Program Files\\Git\\bin';
const windows = (git = 'C:/Program Files/Git/mingw64/libexec/git-core', bash = `${BIN}\\bash.exe`) => ({ platform: 'win32', git: () => git, esiste: (p) => p === bash });

test('#1326 Windows: la bash di Git va davanti a quella di sistema, col nome che il PATH ha già e una volta sola', () => {
  const prima = { Path: 'C:\\Windows\\system32;C:\\Program Files\\Git\\cmd', ALTRO: 'x' };
  const env = conBashDiGit(prima, windows());
  assert.deepEqual(env, { Path: `${BIN};C:\\Windows\\system32;C:\\Program Files\\Git\\cmd`, ALTRO: 'x' });
  assert.equal(prima.Path, 'C:\\Windows\\system32;C:\\Program Files\\Git\\cmd', 'l\'ambiente di partenza non si tocca');
  assert.deepEqual(conBashDiGit(env, windows()), env, 'un secondo passaggio non allunga niente');
  assert.deepEqual(conBashDiGit({}, windows()), { PATH: BIN });
  const dopo = conBashDiGit({ PATH: `C:\\Windows\\system32;${BIN}` }, windows());
  assert.equal(dopo.PATH.split(';')[0], BIN, 'in coda non basta: vince la prima');
});

test('#1326 Git installato per il solo utente, in una cartella con lo spazio nel nome', () => {
  const casa = 'C:\\Users\\agenti AI\\AppData\\Local\\Programs\\Git';
  const env = conBashDiGit({ Path: 'x' }, windows('C:/Users/agenti AI/AppData/Local/Programs/Git/mingw64/libexec/git-core', `${casa}\\bin\\bash.exe`));
  assert.equal(env.Path, `${casa}\\bin;x`);
});

test('#1326 fuori da Windows, senza git o senza una bash accanto a git l\'ambiente resta com\'è', () => {
  const env = { PATH: '/usr/bin' };
  assert.equal(conBashDiGit(env, { platform: 'linux', git: () => assert.fail('non si chiede niente') }), env);
  assert.equal(conBashDiGit(env, { platform: 'win32', git: () => '' }), env);
  assert.equal(conBashDiGit(env, { ...windows(), esiste: () => false }), env);
});

/** La prima cartella del PATH con una bash dentro: è quella che un `spawn('bash')` prende. */
const primaBash = (env) => String(env[Object.keys(env).find((k) => k.toUpperCase() === 'PATH')]).split(delimiter)
  .find((d) => existsSync(join(d, 'bash.exe')));

// Solo su Windows c'è una seconda bash: altrove queste porte non cambiano niente, e il caso qui sopra lo tiene.
const soloWindows = { skip: process.platform !== 'win32' && 'la bash di WSL c\'è solo su Windows' };

test('#1326 le porte degli unit trovano la bash di Git anche con la sola cartella cmd di Git nel PATH', soloWindows, () => {
  const env = { ...process.env };
  const nome = Object.keys(env).find((k) => k.toUpperCase() === 'PATH');
  env[nome] = env[nome].split(';').filter((d) => !/\\Git\\(bin|usr\\bin|mingw64\\bin)\\?$/i.test(d)).join(';');
  assert.match(primaBash(env), /system32/i, 'la condizione del difetto: la prima bash è quella di WSL');

  const visti = [];
  corriFile(REPO, { tipo: 'unit', file: 'tests/unit/x.test.mjs' }, { env, lancia: (c, a, o) => { visti.push(o.env); return { status: 0, stdout: '' }; } });
  assert.match(primaBash(visti[0]), /\\Git\\bin$/i);

  const aiuto = pathToFileURL(join(REPO, 'tests', 'helpers', 'senzaSessione.mjs')).href;
  const codice = `await import(${JSON.stringify(aiuto)});
const { spawnSync } = await import('node:child_process');
console.log(spawnSync('bash', ['-c', 'uname -s'], { encoding: 'utf8' }).stdout.trim());`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codice], { cwd: REPO, env, encoding: 'utf8' });
  assert.match(r.stdout, /^(MINGW|MSYS)/, r.stderr);
});

test('#1326 il lanciatore degli unit passa ai file l\'ambiente con la bash di Git', () => {
  const testo = readFileSync(join(REPO, 'scripts', 'run-unit-tests.mjs'), 'utf8');
  assert.match(testo, /env: \{ \.\.\.conBashDiGit\(ambientePerITest\(process\.env, temp\)\)/);
});
