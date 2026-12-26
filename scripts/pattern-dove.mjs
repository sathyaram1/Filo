#!/usr/bin/env node
// Dove sta la regola di ogni pattern: uno dei due indici, un rimando, o unita a un'altra (#2504).
//   node scripts/pattern-dove.mjs [parola]                    tutti, o quelli col nome o il titolo che la contengono
//   node scripts/pattern-dove.mjs --prima <commit> [parola]   le voci che PATTERNS.md aveva in quel commit
// Esce 1 se una regola è persa: nessun indice né rimando ci arriva.

import { execFileSync } from './lib/lanci-nascosti.cjs';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INDICI, doveStanno, racconti, vociDi } from './lib/pattern-indici.mjs';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const iPrima = args.indexOf('--prima');
const prima = iPrima >= 0 ? args.splice(iPrima, 2)[1] : null;
if (iPrima >= 0 && !prima) {
  console.error('--prima vuole un commit: node scripts/pattern-dove.mjs --prima <commit>');
  process.exit(2);
}
const parola = args.join(' ').trim().toLowerCase();

const titoloDi = (slug) => {
  const f = join(RADICE, 'patterns', `${slug}.md`);
  return existsSync(f) ? readFileSync(f, 'utf8').split(/\r?\n/)[0].replace(/^# /, '') : '(il racconto non c\'è più)';
};

let slugs = racconti(RADICE);
if (prima) {
  try {
    slugs = vociDi(execFileSync('git', ['show', `${prima}:PATTERNS.md`], { cwd: RADICE, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })).map((v) => v.slug);
  } catch {
    process.exit(2);
  }
}

const tutti = doveStanno(RADICE, slugs)
  .map((r) => ({ ...r, titolo: titoloDi(r.slug), raccontoPerso: !existsSync(join(RADICE, 'patterns', `${r.slug}.md`)) }))
  .filter((r) => !parola || `${r.slug} ${r.titolo}`.toLowerCase().includes(parola));

const nomi = new Map(INDICI.map((i) => [i.file, i.nome]));
const perPosto = new Map();
for (const r of tutti) {
  const perso = !r.dove || r.raccontoPerso;
  const posto = perso ? 'PERSA' : r.sotto ? `unita a un'altra` : nomi.has(r.dove) ? `${nomi.get(r.dove)} (${r.dove})` : `rimando in ${r.dove}`;
  perPosto.set(posto, (perPosto.get(posto) || 0) + 1);
  const dettaglio = !perso && r.sotto ? `unita a «${titoloDi(r.sotto)}», ${r.dove}` : posto;
  console.log(`${r.titolo}\n    patterns/${r.slug}.md → ${dettaglio}`);
}
console.log(`\n${tutti.length} regole: ${[...perPosto].map(([p, n]) => `${n} ${p}`).join('; ') || 'nessuna'}.`);
process.exitCode = perPosto.has('PERSA') ? 1 : 0;
