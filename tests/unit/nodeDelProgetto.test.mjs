// Le prove lanciate dove `node` non è quello di `.node-version` passano da sé a quello giusto (#2601): lanciatore degli
// unit, Playwright e prova dei test nuovi. Il Node «giusto» qui è finto, il 99: dice come è stato chiamato.

import '../helpers/senzaSessione.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, collegaCartella, togliCartella } from '../helpers/percorsi.mjs';
import { ambienteColNode, nodeDelProgetto } from '../../scripts/lib/node-del-progetto.cjs';
import { corriFile } from '../../scripts/lib/prova-test-nuovi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const cartelle = [];
after(() => { for (const d of cartelle.splice(0)) togliCartella(d); });
const temporanea = (p) => { const d = cartellaTemporanea(p); cartelle.push(d); return d; };

const POSIX = process.platform !== 'win32';
const soloPosix = { skip: !POSIX && 'il Node finto è uno script di sh' };
const conExecve = { skip: (!POSIX || typeof process.execve !== 'function') && 'questo Node non sa diventare un altro processo' };

/** Una cartella coi Node installati: `node<cartella>` che risponde `versione`. */
function nodeFinto({ cartella = '99', versione = '99.1.0' } = {}) {
  const dove = temporanea('filo-node-finto-');
  const bin = join(dove, `node${cartella}`, 'bin', 'node');
  mkdirSync(dirname(bin), { recursive: true });
  writeFileSync(bin, `#!/bin/sh\nif [ "$1" = "-p" ]; then echo ${versione}; exit 0; fi\necho "FINTO pid=$$ path=$PATH"\nfor a in "$@"; do echo "arg=$a"; done\nexit 7\n`);
  chmodSync(bin, 0o755);
  return { dove, bin, env: { ...process.env, FILO_NODE_CARTELLE: dove } };
}
function albero(versione, file = []) {
  const dir = temporanea('filo-node-albero-');
  if (versione !== null) writeFileSync(join(dir, '.node-version'), `${versione}\n`);
  for (const f of file) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    copyFileSync(join(ROOT, f), join(dir, f));
  }
  return dir;
}

test('sceglie il Node di .node-version, e lo mette davanti nel PATH dei figli', soloPosix, () => {
  const f = nodeFinto();
  const n = nodeDelProgetto(albero('99'), { env: f.env });
  assert.deepEqual(n, { bin: f.bin, cambia: true, nota: '' });
  assert.equal(ambienteColNode(n.bin, { PATH: '/altro' }).PATH, [dirname(f.bin), '/altro'].join(delimiter));
});

test('resta sul Node di chi chiama se è già quello, o se l\'albero non ne chiede uno (il server)', () => {
  const resta = { bin: process.execPath, cambia: false, nota: '' };
  assert.deepEqual(nodeDelProgetto(albero(process.versions.node.split('.')[0])), resta);
  assert.deepEqual(nodeDelProgetto(albero(null)), resta);
});

test('senza il Node giusto resta e lo dice, anche con una cartella che ne contiene un altro', soloPosix, () => {
  for (const f of [nodeFinto({ cartella: '98' }), nodeFinto({ versione: '22.1.0' })]) {
    const n = nodeDelProgetto(albero('99'), { env: f.env });
    assert.equal(n.cambia, false);
    assert.equal(n.bin, process.execPath);
    assert.match(n.nota, /GitHub usa il 99/);
  }
});

test('npm run test:unit passa al Node del progetto con gli stessi argomenti, pid ed esito', conExecve, () => {
  const f = nodeFinto();
  const dir = albero('99', ['scripts/run-unit-tests.mjs', 'scripts/lib/node-del-progetto.cjs', 'scripts/lib/riga-di-comando.mjs', 'scripts/lib/git-senza-firma.cjs', 'scripts/lib/prove-senza-rete.cjs', 'scripts/lib/lanci-nascosti.cjs']);
  const script = join(dir, 'scripts', 'run-unit-tests.mjs');
  const r = spawnSync(process.execPath, [script, '--solo', 'tests/unit/con spazio.test.mjs'], { cwd: dir, env: f.env, encoding: 'utf8' });
  assert.equal(r.status, 7, r.stderr);
  assert.match(r.stdout, new RegExp(`pid=${r.pid} path=${dirname(f.bin)}${delimiter}`));
  assert.deepEqual(r.stdout.split('\n').filter((x) => x.startsWith('arg=')), [`arg=${script}`, 'arg=--solo', 'arg=tests/unit/con spazio.test.mjs']);
});

test('Playwright passa al Node del progetto prima di raccogliere gli spec', conExecve, () => {
  const f = nodeFinto();
  const dir = albero('99', ['package.json', 'playwright.config.js']);
  cpSync(join(ROOT, 'scripts', 'lib'), join(dir, 'scripts', 'lib'), { recursive: true });
  // Risolti, non sotto ROOT: nella prova sulla fusione stanno una cartella più su.
  const moduli = resolve(dirname(createRequire(import.meta.url).resolve('@playwright/test/package.json')), '..', '..');
  collegaCartella(moduli, join(dir, 'node_modules'));
  const cli = join(dir, 'node_modules', '@playwright', 'test', 'cli.js');
  const r = spawnSync(process.execPath, [cli, 'test', 'tests/x.spec.mjs'], { cwd: dir, env: f.env, encoding: 'utf8' });
  assert.equal(r.status, 7, `${r.stdout}\n${r.stderr}`);
  assert.deepEqual(r.stdout.split('\n').filter((x) => x.startsWith('arg=')), [`arg=${cli}`, 'arg=test', 'arg=tests/x.spec.mjs']);
});

test('la prova dei test nuovi corre gli unit dell\'app col Node dell\'app e quelli del server col suo', soloPosix, () => {
  const f = nodeFinto();
  const visti = [];
  const lancia = (cmd, args, opz) => { visti.push({ cmd, path: opz.env.PATH }); return { status: 0, stdout: '' }; };
  corriFile(albero('99'), { file: 'tests/unit/a.test.mjs', tipo: 'unit' }, { lancia, env: f.env });
  corriFile(albero(null), { file: 'functions/test/a.test.js', tipo: 'unit' }, { lancia, env: f.env, cwdRel: 'functions' });
  assert.deepEqual(visti, [
    { cmd: f.bin, path: [dirname(f.bin), f.env.PATH].join(delimiter) },
    { cmd: process.execPath, path: f.env.PATH },
  ]);
});
