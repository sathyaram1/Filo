// #2556 — un menu a icone proprio di una pagina di Filo dice di quale elemento parla: senza `elemento` l'anteprima di
// «Togli» non ha niente da sbiadire, e chi passa sull'icona non vede che cosa se ne andrebbe.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const file = ['pages', 'shared'].flatMap((d) => readdirSync(join(ROOT, 'src', d), { recursive: true })
  .map((f) => join(ROOT, 'src', d, String(f))).filter((f) => f.endsWith('.js')));

// Gli argomenti di ogni chiamata, fino alla parentesi che la chiude.
function chiamate(testo) {
  const out = [];
  for (const m of testo.matchAll(/\.apriVoci\(/g)) {
    let i = m.index + m[0].length;
    const da = i;
    for (let n = 1; n && i < testo.length; i++) n += testo[i] === '(' ? 1 : testo[i] === ')' ? -1 : 0;
    out.push(testo.slice(da, i - 1));
  }
  return out;
}

test('ogni menu proprio di una pagina di Filo passa l\'elemento di cui parla', () => {
  let quante = 0;
  for (const f of file) {
    for (const c of chiamate(readFileSync(f, 'utf8'))) {
      quante++;
      assert.match(c, /\belemento\b/, `${relative(ROOT, f)}: ${c.slice(0, 80)}`);
    }
  }
  assert.ok(quante >= 12, `trovate ${quante} chiamate: la ricerca non le vede più`);
});
