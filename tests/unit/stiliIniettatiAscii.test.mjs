// Gli stili che Filo mette nelle pagine web li legge anche una pagina senza codifica dichiarata (#839.4): un simbolo
// non ASCII scritto letterale lì diventa «â€º». Fuori dai commenti si scrive come escape CSS (`content: '\203A'`).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = (...p) => readFileSync(join(ROOT, ...p), 'utf8');

function fileIniettati() {
  const m = leggi('src', 'main', 'tabs', 'eventi.js').match(/CONTENT_STYLE_FILES\s*=\s*\[([^\]]*)\]/);
  assert.ok(m, 'CONTENT_STYLE_FILES non trovato in tabs/eventi.js');
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
}

test('gli stili iniettati nelle pagine non hanno caratteri non ASCII letterali fuori dai commenti', () => {
  const file = fileIniettati();
  assert.ok(file.includes('popup.css'), 'popup.css deve essere fra gli stili iniettati');
  const trovati = [];
  for (const f of file) {
    const senzaCommenti = leggi('src', 'styles', f).replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
    senzaCommenti.split('\n').forEach((riga, i) => {
      if (/[^\x00-\x7f]/.test(riga)) trovati.push(`${f}:${i + 1}: ${riga.trim()}`);
    });
  }
  assert.deepEqual(trovati, [], 'scrivili come escape CSS, per esempio content: \'\\203A\'');
});

test('la freccia della conferma di «Salva per dopo» è un escape CSS', () => {
  assert.match(leggi('src', 'styles', 'popup.css'), /\.sn-save-confirm-cta::after\s*\{\s*content:\s*' \\203A'/);
});
