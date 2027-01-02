// Sentinella: su Windows un programma lanciato senza `windowsHide: true` da un processo senza console (Filo, uno
// strumento staccato) apre una finestra di terminale sullo schermo di chi lavora (#3455). Vale per scripts/ e src/:
// scripts/ lancia da lib/lanci-nascosti.cjs, che l'opzione la mette da sé; chi usa child_process la scrive a ogni lancio.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const rel = (p) => relative(ROOT, p).replace(/\\/g, '/');

// Chi scrive `windowsHide: false` → quante volte e perché la finestra ci vuole.
const FINESTRA_VOLUTA = {
  'scripts/admin-login.mjs': [1, 'apre il browser sulla pagina di accesso'],
  'scripts/lancia-electron.mjs': [1, 'il comando apre una finestra di Electron da guardare'],
  'src/main/services/barraSiti.js': [1, 'apre un programma che la persona ha messo nella barra'],
  'src/main/services/riavvioPc/sistema.js': [1, 'riapre i programmi che la persona aveva aperti prima del riavvio'],
  'src/main/aggiornamentoDisco.js': [1, 'l\'installatore, che riapre Filo'],
  'src/main/services/portaPassword/browser.js': [1, 'apre il browser da cui l\'utente porta le password'],
  'src/main/services/programmiWindows.js': [1, 'la finestra di Windows dove si sceglie con quale programma aprire il file'],
};

// Chi prende child_process intero: non lancia niente di suo.
const NON_LANCIA = {
  'scripts/lib/lanci-nascosti.cjs': 'è chi aggiunge l\'opzione',
  'scripts/lib/motore-nelle-prove.mjs': 'sostituisce le funzioni e passa avanti le opzioni di chi chiama',
};

const LANCI = ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'];
const MODULO = "['\"](?:node:)?child_process['\"]";

/** I nomi con cui `testo` chiama child_process (alias compresi); `null` se lo importa in un modo che qui non si legge. */
function nomiDeiLanci(testo) {
  const nomi = new Set();
  let letti = 0;
  const PER_NOME = new RegExp(`(?:import\\s*\\{([^}]*)\\}\\s*from\\s*|(?:const|let|var)\\s*\\{([^}]*)\\}\\s*=\\s*(?:require|await\\s+import)\\(\\s*)${MODULO}`, 'g');
  for (const m of testo.matchAll(PER_NOME)) {
    letti += 1;
    for (const pezzo of (m[1] || m[2]).split(',')) {
      const [vero, alias] = pezzo.trim().split(/\s+as\s+|\s*:\s*/);
      if (LANCI.includes(vero)) nomi.add((alias || vero).trim());
    }
  }
  for (const m of testo.matchAll(new RegExp(`require\\(\\s*${MODULO}\\s*\\)\\.(\\w+)`, 'g'))) {
    letti += 1;
    if (LANCI.includes(m[1])) nomi.add(m[1]);
  }
  if (letti < [...testo.matchAll(new RegExp(MODULO, 'g'))].length) return null;
  // `exec = execFileSync`, `const avvia = dip.spawn || require(…).spawn`: il lancio passa sotto un altro nome.
  for (const nome of nomi) {
    for (const m of testo.matchAll(new RegExp(`([\\w$]+)\\s*=(?![=>])[^;,\\n]*?\\b${nome}\\b(?!\\s*[(:=])`, 'g'))) nomi.add(m[1]);
  }
  return nomi;
}

/** La fine (indice della parentesi chiusa) della chiamata che si apre in `da`, saltando stringhe e commenti. */
function fineChiamata(testo, da) {
  let fondo = 0;
  for (let i = da; i < testo.length; i += 1) {
    const c = testo[i];
    if (c === '\'' || c === '"' || c === '`') {
      for (i += 1; i < testo.length && testo[i] !== c; i += 1) if (testo[i] === '\\') i += 1;
    } else if (c === '/' && testo[i + 1] === '/') {
      while (i < testo.length && testo[i] !== '\n') i += 1;
    } else if (c === '(') fondo += 1;
    else if (c === ')') { fondo -= 1; if (fondo === 0) return i; }
  }
  return testo.length;
}

/** Le righe (da 1) dei lanci di `testo` che non dicono niente della finestra; `[0]` se l'import non si legge. */
function lanciConLaFinestra(testo) {
  const nomi = nomiDeiLanci(testo);
  if (nomi === null) return [0];
  const righe = [];
  const forme = [...nomi].map((n) => `(?<![.\\w$])(?<!function )${n.replace(/\$/g, '\\$')}\\(`);
  forme.push(`require\\(\\s*${MODULO}\\s*\\)\\.(?:${LANCI.join('|')})\\(`);
  for (const m of testo.matchAll(new RegExp(forme.join('|'), 'g'))) {
    const apre = m.index + m[0].length - 1;
    const inizioRiga = testo.lastIndexOf('\n', apre) + 1;
    if (/^\s*(\/\/|\*|\/\*)/.test(testo.slice(inizioRiga, apre))) continue;
    const chiamata = testo.slice(apre, fineChiamata(testo, apre) + 1);
    if (!/windowsHide:\s*(true|false)/.test(chiamata)) righe.push(testo.slice(0, apre).split('\n').length);
  }
  return righe.sort((a, b) => a - b);
}

function fileDi(dir, acc = []) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) fileDi(p, acc);
    else if (/\.(mjs|cjs|js)$/.test(e)) acc.push(p);
  }
  return acc;
}

const SORGENTI = ['scripts', 'src'].flatMap((d) => fileDi(join(ROOT, d))).map((p) => ({ nome: rel(p), testo: readFileSync(p, 'utf8') }));

test('la misura vede un lancio senza windowsHide, anche sotto un altro nome, e lascia passare quello che lo chiede', () => {
  const testa = "import { execFileSync, spawn as avvia } from 'node:child_process';\n";
  assert.deepEqual(lanciConLaFinestra(`${testa}execFileSync('git', ['status'], { cwd });\n`), [2]);
  assert.deepEqual(lanciConLaFinestra(`${testa}const f = avvia(node, [script], {\n  detached: true,\n});\n`), [2]);
  assert.deepEqual(lanciConLaFinestra(`${testa}function g({ exec = execFileSync } = {}) {\n  exec('git', []);\n}\n`), [3]);
  assert.deepEqual(lanciConLaFinestra("const { spawnSync } = await import('node:child_process');\nspawnSync('git');\n"), [2]);
  assert.deepEqual(lanciConLaFinestra("const parti = dip.spawn || require('child_process').spawn;\nparti('git', []);\n"), [2]);
  assert.deepEqual(lanciConLaFinestra("require('node:child_process').execFile('net', ['use'], {});\n"), [1]);
  assert.deepEqual(lanciConLaFinestra(`${testa}execFileSync('git', [a(')')], {\n  cwd, windowsHide: true,\n});\n`), []);
  assert.deepEqual(lanciConLaFinestra(`${testa}// execFileSync('git', ['status'])\nre.exec(riga);\n`), []);
  assert.deepEqual(lanciConLaFinestra("import * as cp from 'node:child_process';\ncp.spawn('git');\n"), [0]);
});

test('nessun lancio di scripts/ e src/ apre una finestra senza volerlo', () => {
  const fuori = [];
  for (const { nome, testo } of SORGENTI) {
    if (nome in NON_LANCIA) continue;
    for (const riga of lanciConLaFinestra(testo)) fuori.push(riga ? `${nome}:${riga}` : `${nome}: child_process va importato per nome`);
  }
  assert.deepEqual(fuori.sort(), [], 'questi lanci su Windows aprono una finestra di terminale: in scripts/ si importa '
    + 'da lib/lanci-nascosti.cjs, altrove si scrive `windowsHide: true` nella chiamata');
});

test('chi la finestra la vuole è in elenco, col motivo', () => {
  const trovati = {};
  for (const { nome, testo } of SORGENTI) {
    const n = [...testo.matchAll(/windowsHide:\s*false/g)].length;
    if (n) trovati[nome] = n;
  }
  assert.deepEqual(trovati, Object.fromEntries(Object.entries(FINESTRA_VOLUTA).map(([f, [n]]) => [f, n])));
});

test('uno script che un workflow copia da solo non importa lanci-nascosti, che là non c\'è', () => {
  const dir = join(ROOT, '.github', 'workflows');
  const soli = new Set();
  for (const f of readdirSync(dir)) {
    for (const riga of readFileSync(join(dir, f), 'utf8').split('\n')) {
      if (!/^\s*cp scripts\/|git show "[^"]*:scripts\//.test(riga)) continue;
      for (const m of riga.matchAll(/scripts\/[\w/-]+\.m?js/g)) soli.add(m[0]);
    }
  }
  assert.ok(soli.has('scripts/segna-stabile.mjs') && soli.has('scripts/npm-ci-ritenta.mjs'), 'le copie dei workflow si leggono');
  assert.deepEqual([...soli].filter((f) => /lanci-nascosti/.test(readFileSync(join(ROOT, f), 'utf8'))), []);
});

test('lanci-nascosti aggiunge windowsHide in ogni forma di chiamata, e chi passa false lo tiene', (t) => {
  const L = createRequire(import.meta.url)(join(ROOT, 'scripts', 'lib', 'lanci-nascosti.cjs'));
  const visti = [];
  for (const nome of Object.keys(L)) t.mock.method(cp, nome, (...a) => { visti.push(a); return nome; });
  const cb = () => {};
  assert.equal(L.spawn('git', ['status']), 'spawn');
  L.spawnSync('git', ['status'], { cwd: '/x' });
  L.exec('git status', cb);
  L.execSync('git status', { encoding: 'utf8' });
  L.execFile('git', ['status'], { maxBuffer: 9 }, cb);
  L.execFile('git', undefined, undefined, cb);
  L.execFileSync('git');
  L.spawn('programma', [], { windowsHide: false });
  assert.deepEqual(visti, [
    ['git', ['status'], { windowsHide: true }],
    ['git', ['status'], { windowsHide: true, cwd: '/x' }],
    ['git status', { windowsHide: true }, cb],
    ['git status', { windowsHide: true, encoding: 'utf8' }],
    ['git', ['status'], { windowsHide: true, maxBuffer: 9 }, cb],
    ['git', { windowsHide: true }, cb],
    ['git', { windowsHide: true }],
    ['programma', [], { windowsHide: false }],
  ]);
});

test('lanci-nascosti si importa per nome e lancia davvero, con argomenti, uscita e codice', async () => {
  const { execFileSync, spawnSync } = await import('../../scripts/lib/lanci-nascosti.cjs');
  assert.equal(execFileSync(process.execPath, ['-p', '6*7'], { encoding: 'utf8' }).trim(), '42');
  assert.equal(spawnSync(process.execPath, ['-e', 'process.exit(3)']).status, 3);
});
