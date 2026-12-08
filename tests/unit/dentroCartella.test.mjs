// La regola «questo percorso sta dentro quella cartella» vive in un posto solo (src/main/services/dentroCartella.js):
// fin dove arriva un sì a modificare una cartella, cosa legge una pagina di file, dove cerca l'indice dei documenti.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path, { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { dentro } = require(join(ROOT, 'src', 'main', 'services', 'dentroCartella.js'));

test('la cartella, le sue sottocartelle e una sottocartella che comincia con due punti sono dentro; la vicina col nome che comincia uguale no', () => {
  const P = path.posix;
  assert.equal(dentro('/casa/esportazioni', '/casa/esportazioni', { path: P }), true);
  assert.equal(dentro('/casa/esportazioni', '/casa/esportazioni/2026/a.csv', { path: P }), true);
  assert.equal(dentro('/casa/esportazioni', '/casa/esportazioni/..nascosta/a.csv', { path: P }), true);
  assert.equal(dentro('/casa/esportazioni', '/casa/esportazioni-vecchie/a.csv', { path: P }), false);
  assert.equal(dentro('/casa/esportazioni', '/casa/esportazioni/../segreti/a.txt', { path: P }), false);
  assert.equal(dentro('/casa/esportazioni', '/casa', { path: P }), false);
  assert.equal(dentro('', '/casa', { path: P }), false);
  assert.equal(dentro('/casa', '', { path: P }), false);
});

test('stretto: la cartella stessa non è dentro sé, ciò che contiene sì', () => {
  const P = path.posix;
  assert.equal(dentro('/q', '/q', { path: P, stretto: true }), false);
  assert.equal(dentro('/q', '/q/f.exe', { path: P, stretto: true }), true);
  assert.equal(dentro('/q', '/q/..f.exe', { path: P, stretto: true }), true);
});

test('su Windows un altro disco è fuori, e le barre di tutti e due i tipi valgono', () => {
  const P = path.win32;
  assert.equal(dentro('C:\\Utenti\\a\\Documenti', 'C:/Utenti/a/Documenti/x.pdf', { path: P }), true);
  assert.equal(dentro('C:\\Utenti\\a\\Documenti', 'D:\\Utenti\\a\\Documenti\\x.pdf', { path: P }), false);
  assert.equal(dentro('C:\\Utenti\\a\\Documenti', 'C:\\Utenti\\a\\Documenti\\..\\x.pdf', { path: P }), false);
});

// La regola di contenimento scritta da capo: path.relative(…) seguito, entro tre righe, dal controllo su «..», o il
// confronto del prefisso col separatore, in tutte e due le direzioni, col «+» (#2817.1: il protocollo filo:// l'aveva
// così) o in una stringa modello (#2817.3).
function copiaDellaRegola(testo) {
  const relativo = /\.relative\([^\n]*\)[^\n]*(?:\n[^\n]*){0,3}?startsWith\(\s*[`'"]\.\./;
  const prefisso = /startsWith\([^)\n]*\+\s*(?:\w+\.)?sep\b|\+\s*(?:\w+\.)?sep\s*\)\s*\.startsWith\(|startsWith\([^)\n]*\+\s*[`'"][\\/]/;
  const modello = /startsWith\(\s*`\$\{[^}\n]*\}(?:\$\{\s*(?:\w+\.)?sep\s*\}|\/|\\\\)|startsWith\(\s*`\$\{[^}\n]*\+\s*(?:\w+\.)?sep\s*\}|\$\{\s*(?:\w+\.)?sep\s*\}`\s*\)?\s*\.startsWith\(/;
  return relativo.test(testo) || prefisso.test(testo) || modello.test(testo);
}

test('la sentinella riconosce la regola riscritta col «+» e in una stringa modello, non un prefisso che non è una cartella', () => {
  const copie = [
    'return p === c || p.startsWith(c + path.sep);',
    'return p.startsWith(c + sep);',
    "return p.startsWith(c + '/');",
    'return (c + path.sep).startsWith(p);',
    'return p === c || p.startsWith(`${c}${path.sep}`);',
    'return p.startsWith(`${c}${sep}`);',
    'return p.startsWith(`${c}/`) || p.startsWith(`${c}\\\\`);',
    'return p.startsWith(`${c + path.sep}`);',
    'return `${c}${path.sep}`.startsWith(p);',
    "const r = path.relative(c, p);\nreturn !r.startsWith('..');",
  ];
  for (const c of copie) assert.equal(copiaDellaRegola(c), true, c);
  const altro = ['k.startsWith(`${chat}|`)', 'nome.startsWith(`${f}.`)', "r.startsWith(`..${P.sep}`)", 'p.startsWith(prefisso)'];
  for (const c of altro) assert.equal(copiaDellaRegola(c), false, c);
});

test('nessun altro modulo del main riscrive il conto con path.relative e «..»: chiama dentroCartella', () => {
  const copie = [];
  const giro = (dir) => {
    for (const nome of readdirSync(dir)) {
      const p = join(dir, nome);
      if (statSync(p).isDirectory()) { giro(p); continue; }
      if (!p.endsWith('.js') || p.endsWith('dentroCartella.js')) continue;
      if (copiaDellaRegola(readFileSync(p, 'utf8'))) copie.push(p.slice(ROOT.length + 1));
    }
  };
  giro(join(ROOT, 'src', 'main'));
  assert.deepEqual(copie, []);
});
