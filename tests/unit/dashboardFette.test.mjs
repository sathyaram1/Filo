// Le fette di dashboard.js (#3040): file dashboard.<compito>.js che condividono lo scope globale con dashboard.js.
// Si rompono in silenzio se una manca fra gli <script>, se fa qualcosa al caricamento o se un loro nome ne copre un altro.
// Regola: patterns/una-pagina-divisa-in-parti-la-pagina-possiede-lo-stato.md.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { fileDellaHome } from '../helpers/home.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = join(ROOT, 'src', 'pages', 'dashboard');
const html = readFileSync(join(DIR, 'dashboard.html'), 'utf8');
const fette = readdirSync(DIR).filter((f) => /^dashboard\.[a-z-]+\.js$/.test(f)).sort();
const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');

// I nomi che un file dichiara al primo livello: nelle fette e in dashboard.js stanno a colonna zero.
function nomiDiPrimoLivello(sorgente) {
  const nomi = [];
  for (const m of sorgente.matchAll(/^(?:async\s+)?function\s*\*?\s*([\w$]+)|^(?:const|let|var|class)\s+(\{[^}]*\}|[\w$]+)/gm)) {
    if (m[1]) nomi.push(m[1]);
    else if (m[2].startsWith('{')) nomi.push(...m[2].slice(1, -1).split(',').map((x) => x.split(':').pop().split('=')[0].trim()).filter(Boolean));
    else nomi.push(m[2]);
  }
  return nomi;
}

test('ogni fetta è fra gli <script> della home, prima di dashboard.js che la usa', () => {
  assert.ok(fette.length >= 5, `mi aspetto le fette di dashboard.js, trovate ${fette.length}`);
  const dash = html.indexOf('<script src="dashboard.js">');
  assert.ok(dash > 0, 'dashboard.html non carica più dashboard.js');
  for (const f of fette) {
    const at = html.indexOf(`<script src="${f}">`);
    assert.ok(at > 0, `${f} sta nella cartella della home ma dashboard.html non lo carica: le sue funzioni non esisterebbero`);
    assert.ok(at < dash, `${f} è caricato dopo dashboard.js, che chiama le sue funzioni mentre si avvia`);
  }
  assert.deepEqual(fileDellaHome().map((p) => p.split('/').pop()).sort(), [...fette, 'dashboard.js'].sort());
});

test('una fetta al caricamento dichiara e basta: niente DOM, niente chiamate', () => {
  for (const f of fette) {
    // Un contesto vuoto: una fetta che chiamasse qualcosa o toccasse la pagina mentre si carica qui esploderebbe.
    const sandbox = {};
    sandbox.window = sandbox.self = sandbox;
    vm.createContext(sandbox);
    assert.doesNotThrow(() => vm.runInContext(readFileSync(join(DIR, f), 'utf8'), sandbox, { filename: f }),
      `${f} fa qualcosa al caricamento: lo stato e il cablaggio stanno in dashboard.js, nell'ordine di prima`);
    assert.match(readFileSync(join(DIR, f), 'utf8'), /^(\/\/[^\n]*\n)+\n'use strict';\n/, `${f}: intestazione e poi 'use strict'`);
  }
});

test('i nomi della home non coprono un globale del browser, di un altro script della pagina o del preload', () => {
  const home = new Map();
  for (const f of fileDellaHome()) {
    for (const n of nomiDiPrimoLivello(leggi(f))) {
      assert.ok(!home.has(n), `${n} dichiarato due volte nella home (${home.get(n)} e ${f}): il secondo script non partirebbe`);
      home.set(n, f);
    }
  }
  assert.ok(home.size > 200, `nomi della home letti: ${home.size}`);
  // I globali del browser (lib.dom di TypeScript): una funzione col nome di uno di loro lo rimpiazzerebbe nella pagina.
  const dom = readFileSync(join(dirname(createRequire(import.meta.url).resolve('typescript')), 'lib.dom.d.ts'), 'utf8');
  const browser = new Set([...dom.matchAll(/^declare (?:var|let|const|function) ([\w$]+)/gm)].map((m) => m[1]));
  assert.ok(browser.size > 500, `globali del browser letti: ${browser.size}`);
  const copre = [];
  for (const [n, f] of home) if (browser.has(n)) copre.push(`${n} (${f}) copre il globale del browser`);
  // Gli altri script della pagina stanno in un IIFE: un loro nome di primo livello finirebbe nello stesso scope.
  const altri = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]).filter((s) => !fileDellaHome().some((p) => p.endsWith(`/${s}`)));
  for (const s of altri) {
    const p = s.startsWith('filo://shared/') ? join(ROOT, 'src', 'shared', s.slice(14))
      : s.startsWith('filo://src/') ? join(ROOT, 'src', s.slice(11)) : join(DIR, s);
    for (const n of nomiDiPrimoLivello(readFileSync(p, 'utf8'))) if (home.has(n)) copre.push(`${n} (${home.get(n)}) è anche di ${s}`);
  }
  // Ciò che il preload o un modulo scrivono sul globale (globalThis.X = …) lo rimpiazzerebbe una funzione della home.
  const giro = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'vendor' ? [] : giro(join(d, e.name))) : /\.(m?js|cjs)$/.test(e.name) ? [join(d, e.name)] : []));
  for (const p of giro(join(ROOT, 'src'))) {
    for (const m of readFileSync(p, 'utf8').matchAll(/\b(?:globalThis|window|self|global)\.([\w$]+)\s*=(?!=)/g)) {
      if (home.has(m[1])) copre.push(`${m[1]} (${home.get(m[1])}) è scritto sul globale da ${relative(ROOT, p)}`);
    }
  }
  assert.deepEqual(copre, []);
});
