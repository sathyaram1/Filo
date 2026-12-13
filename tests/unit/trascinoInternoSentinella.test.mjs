// #1544: un tipo `application/x-filo-*` lo può scrivere anche una pagina web, quindi il suo valore si legge solo nel
// modulo dei trascinamenti interni, che lo verifica col main. Eccezione: il segno d'origine dei contatori (#1471), che
// porta solo un nome che il main confronta col suo elenco chiuso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, sep } from 'node:path';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PERMESSI = new Set(['src/shared/trascinoInterno.js', 'src/shared/gestiContati.js']);

function sorgenti(dir) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) { if (n !== 'node_modules' && n !== 'vendor') out.push(...sorgenti(p)); } else if (/\.(?:m?js|html)$/.test(n)) out.push(p);
  }
  return out;
}

test('nessun valore di un tipo application/x-filo- si legge fuori dal modulo dei trascinamenti interni', () => {
  const fuori = [];
  for (const f of sorgenti(join(radice, 'src'))) {
    const rel = relative(radice, f).split(sep).join('/');
    if (PERMESSI.has(rel)) continue;
    const t = readFileSync(f, 'utf8');
    // Letto diretto, o attraverso una costante col nome del tipo.
    const diretto = /getData\(\s*['"`]application\/x-filo-/.test(t);
    const costanti = [...t.matchAll(/(?:const|let|var)\s+([\w$]+)\s*=\s*['"`]application\/x-filo-/g)].map((m) => m[1]);
    const viaCostante = costanti.some((c) => new RegExp(`getData\\(\\s*${c.replace(/\$/g, '\\$')}\\s*\\)`).test(t));
    if (diretto || viaCostante) fuori.push(rel);
  }
  assert.deepEqual(fuori, [], 'leggi il tipo con SN_TRASCINO_INTERNO.arriva (src/shared/trascinoInterno.js)');
});

test('la sentinella riconosce una lettura fuori posto', () => {
  const t = "const T = 'application/x-filo-nuovo'; e.dataTransfer.getData(T);";
  const costanti = [...t.matchAll(/(?:const|let|var)\s+([\w$]+)\s*=\s*['"`]application\/x-filo-/g)].map((m) => m[1]);
  assert.deepEqual(costanti, ['T']);
  assert.ok(new RegExp(`getData\\(\\s*${costanti[0]}\\s*\\)`).test(t));
  assert.ok(/getData\(\s*['"`]application\/x-filo-/.test("dt.getData('application/x-filo-file')"));
});
