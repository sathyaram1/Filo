// Il tetto della parte di prima richiesta che ogni agente riceve dal repo: CLAUDE.md e i file che importa con `@` (#3246).
// Ogni carattere si rilegge a ogni turno di ogni sessione: chi aggiunge una regola ne sposta fuori il racconto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const RADICE = resolve(import.meta.dirname, '..', '..');
// La misura dopo la potatura di #3487, con le sezioni nuove di filo_design.txt (testo dell'owner: non si taglia per
// starci), più un margine che regge una regola corta, non un racconto.
const TETTO = 28700;
// Token per carattere misurati con Haiku 5.5 sul testo di Filo (8.842 token per 31.079 caratteri): solo per il messaggio.
const TOKEN_PER_CARATTERE = 0.285;
// Come Claude Code: un import è una riga che è solo `@percorso`, fuori dai blocchi di codice, fino a cinque salti.
const SALTI = 5;

function imports(testo) {
  const out = [];
  let inBlocco = false;
  for (const riga of testo.split('\n')) {
    if (/^\s*```/.test(riga)) { inBlocco = !inBlocco; continue; }
    const m = !inBlocco && /^@(\S+)\s*$/.exec(riga);
    if (m) out.push(m[1]);
  }
  return out;
}

/** { file: testo } di CLAUDE.md e dei suoi import, nell'ordine in cui Claude Code li carica. */
function primaRichiesta(radice, leggi = (p) => readFileSync(p, 'utf8'), esiste = existsSync) {
  const visti = new Map();
  const visita = (p, salto) => {
    if (visti.has(p) || salto > SALTI || !esiste(p)) return;
    const t = leggi(p);
    visti.set(p, t);
    for (const i of imports(t)) visita(resolve(dirname(p), i), salto + 1);
  };
  visita(join(radice, 'CLAUDE.md'), 0);
  return Object.fromEntries([...visti].map(([p, t]) => [relative(radice, p).split('\\').join('/'), t]));
}

/** Le sezioni `## ` di ogni file con la loro lunghezza, dalla più lunga. */
function sezioni(file) {
  const out = [];
  for (const [nome, t] of Object.entries(file)) {
    const pezzi = t.split(/\n(?=## )/);
    for (const p of pezzi) {
      const titolo = /^## (.+)/.exec(p);
      out.push({ dove: titolo ? `${nome} § ${titolo[1].trim()}` : nome, n: p.length });
    }
  }
  return out.sort((a, b) => b.n - a.n);
}

/** '' sotto il tetto, altrimenti quanto togliere e dove guardare. */
function sopraIlTetto(file, tetto = TETTO) {
  const n = Object.values(file).reduce((s, t) => s + t.length, 0);
  if (n <= tetto) return '';
  const lunghe = sezioni(file).slice(0, 4).map((s) => `${s.dove} (${s.n})`).join(', ');
  return `CLAUDE.md e i suoi import fanno ${n} caratteri (circa ${Math.round(n * TOKEN_PER_CARATTERE)} token a ogni turno), `
    + `il tetto è ${tetto}: togline almeno ${n - tetto}. Le parti più lunghe: ${lunghe}. Il racconto va in patterns/<slug>.md `
    + `(una riga in PATTERNS.md), una regola che si controlla a macchina in una sentinella sotto tests/unit/; `
    + 'in CLAUDE.md resta una riga col rimando.';
}

test('CLAUDE.md e i suoi import stanno sotto il tetto della prima richiesta comune', () => {
  const file = primaRichiesta(RADICE);
  assert.ok(Object.keys(file).length >= 3, `import non letti: ${Object.keys(file).join(', ')}`);
  assert.equal(sopraIlTetto(file), '');
});

test('gli import sono quelli che Claude Code carica: righe @ fuori dai blocchi, relativi al file, senza giri', () => {
  const finti = {
    '/r/CLAUDE.md': 'testa\n@a.txt\n```\n@nel-blocco.txt\n```\nnel testo @b.txt non conta\n@sotto/c.md\n',
    '/r/a.txt': 'a\n@CLAUDE.md\n',
    '/r/sotto/c.md': 'c\n@../a.txt\n@d.md\n',
    '/r/sotto/d.md': 'd',
    '/r/nel-blocco.txt': 'no',
    '/r/b.txt': 'no',
  };
  const file = primaRichiesta('/r', (p) => finti[p.split('\\').join('/').replace(/^[A-Za-z]:/, '')],
    (p) => p.split('\\').join('/').replace(/^[A-Za-z]:/, '') in finti);
  assert.deepEqual(Object.keys(file), ['CLAUDE.md', 'a.txt', 'sotto/c.md', 'sotto/d.md']);
});

test('sopra il tetto il messaggio dice quanto togliere, le sezioni più lunghe e dove spostare il testo', () => {
  const file = { 'CLAUDE.md': `intro\n## Corta\n${'x'.repeat(10)}\n## Lunga\n${'y'.repeat(80)}`, 'filo_design.txt': 'z'.repeat(20) };
  const n = Object.values(file).reduce((s, t) => s + t.length, 0);
  const msg = sopraIlTetto(file, 100);
  assert.match(msg, new RegExp(`fanno ${n} caratteri .*il tetto è 100: togline almeno ${n - 100}\\.`));
  assert.match(msg, /Le parti più lunghe: CLAUDE\.md § Lunga \(\d+\), filo_design\.txt \(20\)/);
  assert.match(msg, /patterns\/<slug>\.md/);
  assert.equal(sopraIlTetto(file, n), '', 'al tetto esatto passa');
});
