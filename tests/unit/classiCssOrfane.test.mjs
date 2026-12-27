// Sentinella: ogni classe scritta in un foglio di stile di Filo la mette qualcuno. Una regola orfana viaggia in ogni
// pagina che carica il foglio (#1103: 114 righe di un popup sparito stavano in ogni sito visitato).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = join(ROOT, 'src');

// Classi che nel codice di Filo non si trovano per forza: `nome → chi la mette`.
const DI_ALTRI = {};

function file(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    if (d.name === 'vendor' || d.name === 'node_modules') return [];
    const p = join(dir, d.name);
    return d.isDirectory() ? file(p) : [p];
  });
}

// I selettori di un foglio: fuori i commenti, le stringhe, gli url e i valori delle dichiarazioni.
export function classiDelFoglio(css) {
  const pulito = css.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/url\([^)]*\)/g, ' ').replace(/"[^"]*"|'[^']*'/g, '""');
  const classi = new Set();
  for (const m of pulito.matchAll(/([^{};]+)\{/g)) {
    for (const c of m[1].matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) classi.add(c[1]);
  }
  return classi;
}

// Le parole del codice, i prefissi di una classe composta (`dash-tipo-${x}`, `'dash-tipo-' + x`), le code che si attaccano
// a una classe intera (`${classe}-testa`), i nodi fra due pezzi (`${classe}--${x}`) e i valori che ci entrano.
export function parole(codice) {
  const code = new Set([...codice.matchAll(/\}(-[a-z][\w-]*)/g)].map((m) => m[1]));
  const nodi = new Set([...codice.matchAll(/\}(-[\w-]*)(?=\$\{)/g)].map((m) => m[1]));
  const valori = new Set([...codice.matchAll(/(['"`])([\w-]+)\1/g)].map((m) => m[2]));
  const intere = new Set();
  const prefissi = new Set();
  for (const m of codice.matchAll(/[A-Za-z_][\w-]*/g)) {
    intere.add(m[0]);
    const dopo = codice.slice(m.index + m[0].length, m.index + m[0].length + 2);
    if (m[0].endsWith('-') && (dopo === '${' || /^['"`]/.test(dopo))) prefissi.add(m[0]);
  }
  return { intere, prefissi, code, nodi, valori };
}

// Il resto di una classe composta dev'essere un valore scritto nel codice: `mg-${tipo}` da solo salvava ogni classe di
// Gestione che comincia per `mg-`, e una regola morta lì non si vedeva.
export function orfane(classi, { intere, prefissi, code, nodi, valori }) {
  const composta = (c) => [...prefissi].some((p) => c.startsWith(p) && valori.has(c.slice(p.length)))
    || [...code].some((k) => c.endsWith(k) && intere.has(c.slice(0, -k.length)))
    || [...nodi].some((n) => {
      const i = c.indexOf(n);
      return i > 0 && intere.has(c.slice(0, i)) && valori.has(c.slice(i + n.length));
    });
  return [...classi].filter((c) => !intere.has(c) && !composta(c));
}

test('ogni classe dei fogli di stile la mette qualcuno', () => {
  const tutti = file(SRC);
  const stile = /<style[^>]*>([\s\S]*?)<\/style>/g;
  const fogli = [];
  let codice = '';
  for (const p of tutti) {
    if (p.endsWith('.css')) fogli.push([p, readFileSync(p, 'utf8')]);
    else if (/\.(js|mjs)$/.test(p)) codice += `\n${readFileSync(p, 'utf8').replace(/^\s*\/\/.*$/gm, '')}`;
    else if (p.endsWith('.html')) {
      const html = readFileSync(p, 'utf8');
      for (const m of html.matchAll(stile)) fogli.push([p, m[1]]);
      codice += `\n${html.replace(stile, '').replace(/<!--[\s\S]*?-->/g, '')}`;
    }
  }
  assert.ok(fogli.length > 30, `fogli letti: ${fogli.length}`);
  const viste = parole(codice);
  const morte = fogli.flatMap(([p, css]) => orfane(classiDelFoglio(css), viste)
    .filter((c) => !Object.hasOwn(DI_ALTRI, c)).map((c) => `${relative(ROOT, p)}: .${c}`));
  assert.deepEqual(morte, [], 'classi che nessuno mette: togli la regola, o dichiara chi la mette in DI_ALTRI');
});

test('la sentinella vede una classe orfana, e non scambia per orfana una composta', () => {
  const classi = classiDelFoglio('/* .commento {} */ @media (max-width: 1.5px) { .viva:hover > .morta, .a-tipo-uno { width: 1.5em; background: url(x.png); } }');
  assert.deepEqual([...classi].sort(), ['a-tipo-uno', 'morta', 'viva']);
  assert.deepEqual(orfane(classi, parole("const t = 'uno'; el.className = `viva a-tipo-${t}`;")), ['morta']);
  assert.deepEqual(orfane(classi, parole("const t = 'uno'; el.className = 'viva ' + 'a-tipo-' + t; // morta-anzi")), ['morta']);
  // Un prefisso comune a tutta la pagina salva solo i valori che gli si danno.
  assert.deepEqual(orfane(new Set(['mg-ok', 'mg-arrivo']), parole("stato('ok'); el.className = `mg-${kind}`;")), ['mg-arrivo']);
  assert.deepEqual(orfane(new Set(['mg-tipo--fare', 'mg-tipo--boh']), parole("segno('mg-tipo'); `${cls}--${x ? 'fare' : 'altro'}`")), ['mg-tipo--boh']);
  // La testa della pila degli avvisi (avvisiTempo.js) prende il nome dalla classe della pila.
  assert.deepEqual(orfane(new Set(['ed-pila-testa', 'zz-testa']), parole("pila({ classe: 'ed-pila' }); t.className = `${classe}-testa`;")), ['zz-testa']);
});
