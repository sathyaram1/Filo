// Sentinella: un programma lanciato staccato su Windows nasce senza console, e ogni programma che lancia a sua volta
// senza `windowsHide: true` apre una finestra di terminale sullo schermo di chi lavora (#3455). Guarda i moduli che
// girano dentro i programmi staccati di scripts/; la regola per tutti gli altri lanci è il lavoro di #3455.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const rel = (p) => relative(ROOT, p).replace(/\\/g, '/');

// Chi lancia staccato → il programma che parte. `null` col motivo: il lancio non arriva mai su Windows.
const CHI_STACCA = {
  'scripts/dichiara-spinte.mjs': 'scripts/dichiara-spinte.mjs',
  'scripts/statusline.mjs': 'scripts/statusline.mjs',
  'scripts/lib/biglietto-locale.mjs': 'scripts/biglietto.mjs',
  'scripts/lib/letture-esterne.mjs': 'scripts/biglietto.mjs',
  'scripts/lib/routine-beat.mjs': null, // il battito delle routine: gira nel contenitore Linux
  'scripts/lib/schermo-virtuale.mjs': null, // xvfb-run: solo Linux senza schermo
};

const LANCI = ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'];

/** I nomi con cui `testo` chiama child_process (alias compresi); `null` se lo importa in un modo che qui non si legge. */
function nomiDeiLanci(testo) {
  const nomi = new Set();
  let visto = false;
  const RE = /(?:import\s*\{([^}]*)\}\s*from\s*|(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\(\s*)['"](?:node:)?child_process['"]/g;
  for (const m of testo.matchAll(RE)) {
    visto = true;
    for (const pezzo of (m[1] || m[2]).split(',')) {
      const [vero, alias] = pezzo.trim().split(/\s+as\s+|\s*:\s*/);
      if (LANCI.includes(vero)) nomi.add((alias || vero).trim());
    }
  }
  if (!visto && /['"](?:node:)?child_process['"]/.test(testo)) return null;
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

/** Le righe (da 1) dei lanci di programmi di `testo` che non chiedono `windowsHide: true`; `[0]` se l'import non si legge. */
function lanciConLaFinestra(testo) {
  const nomi = nomiDeiLanci(testo);
  if (nomi === null) return [0];
  const righe = [];
  for (const nome of nomi) {
    const RE = new RegExp(`(^|[^.\\w$])${nome.replace(/\$/g, '\\$')}\\(`, 'g');
    for (const m of testo.matchAll(RE)) {
      const apre = m.index + m[0].length - 1;
      const inizioRiga = testo.lastIndexOf('\n', apre) + 1;
      if (/^\s*(\/\/|\*|\/\*)/.test(testo.slice(inizioRiga, apre))) continue;
      const chiamata = testo.slice(apre, fineChiamata(testo, apre) + 1);
      if (!/windowsHide:\s*true/.test(chiamata)) righe.push(testo.slice(0, apre).split('\n').length);
    }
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

/** I file che `ingresso` carica, lui compreso: import statici, dinamici e require con un percorso relativo scritto. */
function caricati(ingresso) {
  const visti = new Set();
  const coda = [resolve(ROOT, ingresso)];
  const RE = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g;
  while (coda.length) {
    const f = coda.pop();
    if (visti.has(f) || !existsSync(f)) continue;
    visti.add(f);
    for (const m of readFileSync(f, 'utf8').matchAll(RE)) coda.push(resolve(dirname(f), m[1]));
  }
  return [...visti];
}

test('la misura vede un lancio senza windowsHide, anche con un alias, e lascia passare quello che lo chiede', () => {
  const testa = "import { execFileSync, spawn as avvia } from 'node:child_process';\n";
  assert.deepEqual(lanciConLaFinestra(`${testa}execFileSync('git', ['status'], { cwd });\n`), [2]);
  assert.deepEqual(lanciConLaFinestra(`${testa}const f = avvia(node, [script], {\n  detached: true,\n});\n`), [2]);
  assert.deepEqual(lanciConLaFinestra(`${testa}execFileSync('git', [a(')')], {\n  cwd, windowsHide: true,\n});\n`), []);
  assert.deepEqual(lanciConLaFinestra(`${testa}// execFileSync('git', ['status'])\nre.exec(riga);\n`), []);
  assert.deepEqual(lanciConLaFinestra("import * as cp from 'node:child_process';\ncp.spawn('git');\n"), [0]);
});

test('ogni lancio staccato di scripts/ è in elenco, col programma che fa partire', () => {
  const trovati = fileDi(join(ROOT, 'scripts')).filter((p) => /detached:\s*true/.test(readFileSync(p, 'utf8'))).map(rel).sort();
  assert.deepEqual(trovati, Object.keys(CHI_STACCA).sort(),
    'un lancio staccato nuovo si aggiunge a CHI_STACCA col programma che fa partire: i moduli che quel programma carica vanno guardati');
});

test('dentro un programma staccato nessun lancio apre una finestra', () => {
  const ingressi = [...new Set(Object.values(CHI_STACCA).filter(Boolean))];
  const fuori = [];
  for (const f of new Set(ingressi.flatMap(caricati))) {
    for (const riga of lanciConLaFinestra(readFileSync(f, 'utf8'))) {
      fuori.push(riga ? `${rel(f)}:${riga}` : `${rel(f)}: child_process va importato per nome`);
    }
  }
  assert.deepEqual(fuori.sort(), [], 'a questi lanci manca `windowsHide: true`: su Windows aprono una finestra di terminale');
});
