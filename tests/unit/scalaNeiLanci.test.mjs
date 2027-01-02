// Sentinella: la manopola dello zoom di sistema (FILO_TEST_SCALE, tests/helpers/scala.mjs) deve arrivare a OGNI lancio
// di Filo sotto tests/, e un valore sbagliato deve fermare. La regola è sul singolo LANCIO, non sul file: un file che
// usa già `argomentiScala` non copre un secondo lancio che se la dimentica (#1323).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TESTS = join(__dirname, '..');

// La prova d'avvio apre Filo al 100% di proposito: guarda l'avvio, non l'impaginazione, e con la manopola accesa lo
// dice (la seconda prova qui sotto).
const ESCLUSI = new Set(['smoke.mjs']);

// Tutti i .mjs sotto tests/, escluse le cartelle di lavoro rigenerate e gli unit (parlano dei lanci, non lanciano).
function fileDiTest(dir = TESTS, out = []) {
  for (const nome of readdirSync(dir)) {
    if (nome.startsWith('.') || nome === 'node_modules') continue;
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) { if (p !== join(TESTS, 'unit')) fileDiTest(p, out); } else if (nome.endsWith('.mjs')) out.push(p);
  }
  return out;
}

// Dove si chiude la parentesi aperta in `i`, saltando stringhe e commenti. Con -1 il sorgente non si chiude.
function chiusa(src, i) {
  const apre = '([{', chiude = ')]}';
  let prof = 0;
  for (let k = i; k < src.length; k++) {
    const c = src[k];
    if (c === '/' && src[k + 1] === '/') { k = src.indexOf('\n', k); if (k < 0) return -1; continue; }
    if (c === '/' && src[k + 1] === '*') { k = src.indexOf('*/', k + 2) + 1; if (k <= 0) return -1; continue; }
    if (c === '\'' || c === '"') { for (k++; k < src.length && src[k] !== c; k++) if (src[k] === '\\') k++; continue; }
    if (c === '`') {
      for (k++; k < src.length && src[k] !== '`'; k++) {
        if (src[k] === '\\') k++;
        else if (src[k] === '$' && src[k + 1] === '{') { const f = chiusa(src, k + 1); if (f < 0) return -1; k = f; }
      }
      continue;
    }
    if (apre.includes(c)) prof++;
    else if (chiude.includes(c) && --prof === 0) return k;
  }
  return -1;
}

// Il testo che dichiara `nome` nel file (le opzioni messe da parte, o la funzione che le compone), o ''.
function dichiarazione(src, nome) {
  const m = new RegExp(`(?:const|let|var)\\s+${nome}\\s*=|function\\s+${nome}\\s*\\(`).exec(src);
  if (!m) return '';
  let k = m.index + m[0].length - (m[0].endsWith('(') ? 1 : 0);
  // Una funzione: i parametri, poi il corpo. Un valore: il primo gruppo dopo `=`, più l'eventuale corpo di una freccia.
  for (let gruppi = 0; gruppi < 2 && k < src.length; gruppi++) {
    const a = src.slice(k).search(/[([{]/);
    if (a < 0) break;
    const f = chiusa(src, k + a);
    if (f < 0) break;
    k = f + 1;
    if (!/^\s*(=>|\{)/.test(src.slice(k)) && !m[0].startsWith('function')) break;
  }
  return src.slice(m.index, k);
}

/**
 * I lanci di Electron di un sorgente che non passano `argomentiScala`, come numeri di riga. Un lancio è
 * `electron.launch(…)` o uno `spawn`/`spawnSync` del binario di Electron; se gli si passa un nome (le opzioni messe in
 * una costante, o la funzione che le compone) si guarda la sua dichiarazione nello stesso file.
 */
export function lanciSenzaScala(src) {
  const riga = (i) => src.slice(0, i).split('\n').length;
  const senza = [];
  const lanci = /(?<![\w$])(?:electron\.launch|spawn(?:Sync)?)\s*\(/g;
  for (let m; (m = lanci.exec(src));) {
    const apre = m.index + m[0].length - 1;
    const fine = chiusa(src, apre);
    const argomenti = fine < 0 ? src.slice(apre) : src.slice(apre + 1, fine);
    if (m[0].startsWith('spawn') && !/electron/i.test(argomenti.split(',')[0])) continue;
    if (argomenti.includes('argomentiScala')) continue;
    // `lancio()` è quello della fixture, che la scala la passa già.
    if (/\blancio\(/.test(argomenti) && src.includes("'./helpers/appCondivisa.mjs'")) continue;
    const nomi = [...argomenti.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*(?=[,()]|$)/g)].map((x) => x[1]);
    if (nomi.some((n) => dichiarazione(src, n).includes('argomentiScala'))) continue;
    senza.push(riga(m.index));
  }
  return senza;
}

test('ogni lancio di Electron sotto tests/ passa il fattore di scala', () => {
  const senza = [];
  for (const p of fileDiTest()) {
    const nome = relative(TESTS, p).replace(/\\/g, '/');
    if (ESCLUSI.has(nome)) continue;
    for (const r of lanciSenzaScala(readFileSync(p, 'utf8'))) senza.push(`${nome}:${r}`);
  }
  assert.deepEqual(senza, [],
    'questi lanci aprono Filo ignorando FILO_TEST_SCALE: '
    + 'importa `argomentiScala` da ./helpers/scala.mjs (o dalla fixture) e passalo in args');
});

test('un secondo lancio senza la manopola, in un file che la usa già, si vede', () => {
  // Il nome del lancio si compone: scritto per intero, la sentinella dei servizi chiusi scambierebbe questo file per uno
  // che apre Filo.
  const L = ['electron', 'launch'].join('.');
  const file = [
    "import { argomentiScala } from './helpers/scala.mjs';",
    `const a = await ${L}({ args: [...argomentiScala, '.'], env });`,
    `const b = await ${L}({ args: ['.'], env });`,
    "const opzioni = { args: [...argomentiScala, '.'] };",
    `const c = await ${L}(opzioni);`,
    "function lancio(dati, { x } = {}) { return { args: [...argomentiScala, '.'], env: { dati } }; }",
    `const d = await ${L}(lancio(dir));`,
    "const nude = { args: ['.'] };",
    `const e = await ${L}(nude);`,
    "const p = spawn(ELECTRON, ['.'], { cwd });",
    "const q = spawnSync(electronPath, [...argomentiScala, '.']);",
    "const r = spawn('git', ['status']);",
  ].join('\n');
  assert.deepEqual(lanciSenzaScala(file), [3, 9, 10]);
});

test('la prova d\'avvio, che non scala di proposito, lo dice quando la manopola è accesa', () => {
  const src = readFileSync(join(TESTS, 'smoke.mjs'), 'utf8');
  assert.match(src, /import \{ SCALA \} from '\.\/helpers\/scala\.mjs'/, 'la prova d\'avvio legge la manopola dal posto solo');
  assert.match(src, /if \(SCALA\)[^\n]*console\.(log|warn)\([^\n]*100%/, 'con la manopola accesa la prova d\'avvio dice che gira al 100%');
});

test('un fattore di scala scritto male ferma invece di girare al 100% in silenzio', async () => {
  const { leggiScala } = await import('../helpers/scala.mjs');
  // Vuoto o assente: nessuna manopola, si gira al 100% ed è quello che si voleva.
  for (const niente of [undefined, null, '', '   ']) assert.equal(leggiScala(niente), 0);
  for (const [testo, atteso] of [['1', 1], ['1.25', 1.25], ['2', 2], [' 1.5 ', 1.5]]) {
    assert.equal(leggiScala(testo), atteso);
  }
  for (const brutto of ['125', 'abc', '0', '-1', '10', 'NaN']) {
    assert.throws(() => leggiScala(brutto), /FILO_TEST_SCALE/, `"${brutto}" doveva fermare`);
  }
  // Il caso di battitura più probabile suggerisce il valore giusto.
  assert.throws(() => leggiScala('125'), /Forse intendevi 1\.25/);
});
