// Gli indici dei pattern: come si legge una voce, quanto può essere lunga, e dove sta ogni racconto di patterns/ (#2504).
// La stessa regola per `scripts/pattern-dove.mjs` e per la sentinella tests/unit/patternsIndex.test.mjs. Solo lettura.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const INDICI = Object.freeze([
  Object.freeze({ file: 'PATTERNS.md', nome: 'indice', tetto: 2500 }),
  Object.freeze({ file: 'PATTERNS-SICUREZZA.md', nome: 'indice di sicurezza', tetto: 1000 }),
]);
// I documenti che tengono le regole uscite dagli indici, con una riga di rimando al racconto.
export const RIMANDI = Object.freeze(['CLAUDE.md', 'docs/sviluppo.md', 'FEEDBACK-STATES.md']);
export const TETTO_VOCE = 25;
export const TETTO_FRASE = 20;
export const TETTO_INTRODUZIONE = 120;

// Una voce: `- **[Titolo](patterns/<slug>.md)** — frase`, o il solo titolo.
const RIGA = /^- \*\*\[(.+)\]\(patterns\/([a-z0-9-]+)\.md\)\*\*(?:\s+—\s+(.*))?$/;
// `\r?`: con un checkout a CRLF `$` non arriva a fine riga e l'indice risulta vuoto (#565).
const righeDi = (testo) => String(testo).split(/\r?\n/);

/** Le parole che si leggono: quelle con una lettera o una cifra, senza l'indirizzo dei collegamenti. PURA. */
export function contaParole(testo) {
  return String(testo).replace(/\]\([^)]*\)/g, ']').split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p)).length;
}

/** Le voci di un indice, nell'ordine. PURA. */
export function vociDi(testo) {
  return righeDi(testo).flatMap((riga, i) => {
    const m = RIGA.exec(riga);
    if (!m) return [];
    const frase = (m[3] || '').trim();
    return [{ n: i + 1, titolo: m[1], slug: m[2], frase, parole: contaParole(riga), paroleFrase: contaParole(frase) }];
  });
}

/** Le righe che cominciano come una voce e non ne rispettano la forma: sparirebbero da ogni controllo. PURA. */
export function righeSospette(testo) {
  return righeDi(testo).flatMap((riga, i) => (/^\s*[-*] \*{0,2}\[/.test(riga) && !RIGA.test(riga) ? [`riga ${i + 1}: ${riga.slice(0, 80)}`] : []));
}

/** Cosa accorciare in un indice, in parole: un elenco vuoto vuol dire che sta nei tetti. PURA. */
export function troppoLungo({ file, testo, tetto }) {
  const voci = vociDi(testo);
  const fuori = voci
    .filter((v) => v.parole > TETTO_VOCE || v.paroleFrase > TETTO_FRASE)
    .map((v) => `${file} riga ${v.n}, «${v.titolo}»: ${v.parole} parole (tetto ${TETTO_VOCE}), di cui ${v.paroleFrase} nella frase (tetto ${TETTO_FRASE}). Accorciala: il resto va in patterns/${v.slug}.md`);
  const righeVoce = new Set(voci.map((v) => v.n));
  const introduzione = contaParole(righeDi(testo).filter((_, i) => !righeVoce.has(i + 1)).join('\n'));
  if (introduzione >= TETTO_INTRODUZIONE) fuori.push(`${file}: ${introduzione} parole fuori dalle voci, devono stare sotto ${TETTO_INTRODUZIONE}`);
  const totale = contaParole(testo);
  if (totale > tetto) {
    const lunghe = [...voci].sort((a, b) => b.parole - a.parole).slice(0, 5).map((v) => `«${v.titolo}» (${v.parole})`);
    fuori.push(`${file}: ${totale} parole, tetto ${tetto}. Le voci più lunghe, da accorciare per prime: ${lunghe.join(', ')}`);
  }
  return fuori;
}

/** Lo slug del racconto che tiene la regola di questo, dalla riga che riporta all'indice; `null` se la tiene da sé. PURA. */
export function unitaSotto(racconto) {
  const ritorno = righeDi(racconto).find((r) => r.includes('](../PATTERNS.md)')) || '';
  const m = /\bsta sotto \[[^\]]+\]\(([a-z0-9-]+)\.md\)/.exec(ritorno);
  return m ? m[1] : null;
}

/** Gli slug dei racconti di patterns/. */
export function racconti(radice) {
  return readdirSync(join(radice, 'patterns')).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).sort();
}

/**
 * Dove sta la regola di ogni racconto: `{ slug, dove, sotto }`, con `dove` il file che la tiene (`null` se nessuno) e
 * `sotto` il racconto a cui è unita. Un racconto unito a uno che nessun file tiene è perso come lui.
 */
export function doveStanno(radice, slugs = racconti(radice)) {
  const leggi = (f) => { try { return readFileSync(join(radice, f), 'utf8'); } catch { return ''; } };
  const posti = new Map();
  for (const { file } of INDICI) for (const v of vociDi(leggi(file))) if (!posti.has(v.slug)) posti.set(v.slug, file);
  for (const file of RIMANDI) for (const m of leggi(file).matchAll(/patterns\/([a-z0-9-]+)\.md/g)) if (!posti.has(m[1])) posti.set(m[1], file);
  return slugs.map((slug) => {
    if (posti.has(slug)) return { slug, dove: posti.get(slug), sotto: null };
    const sotto = unitaSotto(leggi(`patterns/${slug}.md`));
    return { slug, dove: (sotto && posti.get(sotto)) || null, sotto };
  });
}
