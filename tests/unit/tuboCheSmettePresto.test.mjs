// Nei passi dei workflow niente tubo verso un comando che smette di leggere presto (grep -q, head, sed q, awk exit, read):
// con `shell: bash` Actions accende pipefail, e il SIGPIPE di chi scrive ancora fa fallire il passo (#2402).
// Il taglio lo fa chi scrive (`git log --max-count`, `--max-caratteri`), la ricerca legge da `<<< "$VAR"` o da un file.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOWS = join(ROOT, '.github', 'workflows');

// Fino al tubo dopo, saltando intere le stringhe fra virgolette: una barra lì dentro non è un tubo, un «-q» non è un'opzione.
const ARGOMENTI = String.raw`(?:"[^"]*"|'[^']*'|[^|\n"'])*?`;
const SMETTE_PRESTO = [
  String.raw`head\b`,
  String.raw`read\b`,
  String.raw`[efz]?grep\b${ARGOMENTI}\s(?:-[A-Za-z]*[qmlL]|--(?:quiet|silent|max-count|files-with))`,
  String.raw`sed\s[^|\n]*?[\d/$;{'"\s][qQ]\s*\d*\s*(?:['";}\s]|$)`,
  String.raw`[gmn]?awk\s[^\n]*\bexit\b`,
].join('|');
// Non il secondo di `||`, né il blocco di testo di YAML (`run: |`). Il comando può stare a capo, o dietro variabili e percorso.
const TUBO = new RegExp(String.raw`(?<![|]|:[ \t]*)\|&?\s*(?:[A-Za-z_]\w*=\S*\s+|(?:command|env|sudo)\s+)*(?:[\w./-]*/)?(?:${SMETTE_PRESTO})`, 'g');

/** I tubi vietati di un workflow, `riga: testo`. I commenti si svuotano, non si tolgono: il numero di riga resta giusto. */
function tubiVietati(testo) {
  const righe = testo.split(/\r?\n/).map((r) => (r.trimStart().startsWith('#') ? '' : r));
  const pulito = righe.join('\n');
  return [...pulito.matchAll(TUBO)].map((m) => {
    const n = pulito.slice(0, m.index).split('\n').length;
    return `${n}: ${righe[n - 1].trim()}`;
  });
}

test('il riconoscitore prende i comandi che smettono di leggere presto e lascia gli altri', () => {
  for (const riga of [
    'echo "$ELENCO" | grep -qx "$ATTESO" || exit 1',
    'lipo -info x | grep -q arm64',
    'cat f | grep -E -q "a|b"',
    'cat f | grep -E "a|b" -q',
    'cat f | grep --quiet a',
    'cat f | grep -m1 a',
    'cat f | grep --max-count=3 a',
    'node scripts/rossi-unit.mjs unit.log 2>/dev/null | head -80 || echo niente',
    '$(git log --format=x "${VERDE}..HEAD" 2>/dev/null | head -40)"',
    "COMMIT=$(printf '%s\\n' \"$TUTTI\" | head -n 40)",
    'cat f |& head',
    'cat f | LC_ALL=C /usr/bin/head -c 100',
    'cat f |\n  head -5',
    'cat f \\\n  | head -5',
    "cat f | sed '40q'",
    "cat f | sed -n '1,40p;40q'",
    'cat f | sed 5q',
    "cat f | awk 'NR > 40 { exit } { print }'",
    'cat f | read -r PRIMA',
  ]) assert.equal(tubiVietati(riga).length, 1, riga);
  for (const riga of [
    'grep -qxF "$ATTESO" <<< "$ELENCO" || exit 1',
    'grep -q x file.yml',
    'grep -q "a\\|b" file || head -5 file',
    'head -n 40 file.txt',
    'cat f | grep -c x',
    'cat f | grep -v "x -q"',
    'ls | grep -v quick',
    'cat f | tail -n 40',
    "cat f | sed 's/a/q/'",
    "cat f | tr -d '\\r'",
    "cat f | awk '{ print $1 }'",
    'cat f | tee head.log',
    '        run: |\n          head -5 file',
    '        # prima era: cat f | head -5',
  ]) assert.deepEqual(tubiVietati(riga), [], riga);
});

test('nessun workflow manda un tubo in un comando che smette di leggere presto', () => {
  const file = readdirSync(WORKFLOWS).filter((n) => /\.ya?ml$/.test(n));
  assert.ok(file.length, 'nessun workflow letto');
  const trovati = file.flatMap((nome) => tubiVietati(readFileSync(join(WORKFLOWS, nome), 'utf8')).map((t) => `${nome}:${t}`));
  assert.deepEqual(trovati, [], 'con pipefail il passo si ferma quando chi scrive ha ancora da dire: il taglio lo fa chi scrive');
});
