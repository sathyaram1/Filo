// #1435 — la vista codice dell'Editor: quale lingua ha un file (src/shared/linguaggiCodice.js) e come si colora una
// riga (src/shared/evidenziaCodice.js), senza DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'linguaggiCodice.js'));
require(join(ROOT, 'src', 'shared', 'evidenziaCodice.js'));
const L = globalThis.SN_LINGUAGGI_CODICE;
const E = globalThis.SN_EVIDENZIA_CODICE;

const colori = (lingua, righe) => {
  let stato = null;
  return righe.map((r) => {
    const out = E.riga(lingua, r, stato);
    assert.equal(out.pezzi.map((p) => p[1]).join(''), r, `i pezzi ridanno la riga «${r}»`);
    stato = out.stato;
    return out.pezzi;
  });
};
const di = (pezzi, cls) => pezzi.filter((p) => p[0] === cls).map((p) => p[1]);

test('la lingua viene dall\'estensione, dal nome o dal contenuto', () => {
  assert.deepEqual(L.riconosci('C:\\progetti\\app.js'), { lingua: 'javascript', codice: true });
  assert.deepEqual(L.riconosci('/home/a/script.PY'), { lingua: 'python', codice: true });
  assert.deepEqual(L.riconosci('/home/a/Makefile'), { lingua: 'shell', codice: true });
  assert.deepEqual(L.riconosci('/home/a/avvia', '#!/usr/bin/env python3\nprint(1)\n'), { lingua: 'python', codice: true });
  assert.deepEqual(L.riconosci('/home/a/avvia', '#!/bin/bash\necho ciao\n'), { lingua: 'shell', codice: true });
  assert.deepEqual(L.riconosci('/home/a/dati', '{"a": [1, 2]}'), { lingua: 'json', codice: true });
  assert.deepEqual(L.riconosci('/home/a/note.txt', 'una lista della spesa'), { lingua: 'testo', codice: false });
  assert.deepEqual(L.riconosci('/home/a/senza-estensione', 'ciao'), { lingua: 'testo', codice: false });
});

test('il comando per eseguire un file si scrive per la shell di quel sistema', () => {
  assert.equal(L.comando('javascript', '/a/b/app.js', 'linux'), "node 'app.js'");
  assert.equal(L.comando('python', 'C:\\x\\uno due.py', 'win32'), 'python "uno due.py"');
  assert.equal(L.comando('python', '/x/it\'s.py', 'darwin'), "python3 'it'\\''s.py'");
  assert.equal(L.comando('batch', 'C:\\x\\go.bat', 'win32'), '& ".\\go.bat"');
  assert.equal(L.comando('rust', '/x/main.rs', 'linux'), '', 'senza un modo solo, il comando lo scrive l\'utente');
});

test('le associazioni prendono il codice, non le pagine web né il testo semplice', () => {
  const a = L.associazioni();
  for (const e of ['js', 'py', 'json', 'ts', 'sh', 'ps1', 'go', 'rs', 'c', 'cpp', 'java']) assert.ok(a.ext.includes(e), e);
  for (const e of ['html', 'htm', 'txt', 'svg', 'log', 'csv']) assert.ok(!a.ext.includes(e), e);
  assert.ok(a.mime.includes('text/x-python'));
  assert.ok(a.uti.includes('public.python-script'));
  assert.equal(new Set(a.ext).size, a.ext.length, 'nessuna estensione due volte');
});

test('JavaScript: parole chiave, stringhe, numeri, commenti e funzioni', () => {
  const [r] = colori('javascript', ['const x = conta("ciao", 42); // fine']);
  assert.deepEqual(di(r, 'k'), ['const']);
  assert.deepEqual(di(r, 's'), ['"ciao"']);
  assert.deepEqual(di(r, 'n'), ['42']);
  assert.deepEqual(di(r, 'c'), ['// fine']);
  assert.deepEqual(di(r, 'f'), ['conta']);
});

test('un commento a blocco e una stringa modello passano alla riga dopo', () => {
  const r = colori('javascript', ['let a = 1; /* inizio', 'ancora commento', 'fine */ return a', 'const t = `uno', 'due ${x}', 'tre` + 1']);
  assert.deepEqual(di(r[1], 'c'), ['ancora commento']);
  assert.deepEqual(di(r[2], 'c'), ['fine */']);
  assert.deepEqual(di(r[2], 'k'), ['return']);
  assert.deepEqual(di(r[4], 's'), ['due ${x}']);
  assert.deepEqual(di(r[5], 's'), ['tre`']);
  assert.deepEqual(di(r[5], 'n'), ['1']);
});

test('Python: tripla virgoletta su più righe, commento col cancelletto, decoratore', () => {
  const r = colori('python', ['@app.route("/")', 'def f(x):  # nota', '    """doc', '    ancora"""', '    return None']);
  assert.deepEqual(di(r[0], 'd'), ['@app']);
  assert.deepEqual(di(r[1], 'k'), ['def']);
  assert.deepEqual(di(r[1], 'c'), ['# nota']);
  assert.deepEqual(di(r[3], 's'), ['    ancora"""']);
  assert.deepEqual(di(r[4], 'l'), ['None']);
});

test('un apostrofo nel testo non apre una stringa che non si chiude', () => {
  const [r] = colori('rust', ["fn f<'a>(x: &'a str) {}"]);
  assert.deepEqual(di(r, 's'), []);
  assert.deepEqual(di(r, 'k'), ['fn']);
});

test('HTML: tag, attributi, valori e commenti su più righe', () => {
  const r = colori('html', ['<a href="x.html" class=\'b\'>ciao &amp; addio</a> <!-- uno', 'due -->']);
  assert.deepEqual(di(r[0], 't'), ['<a', '>', '</a', '>']);
  assert.deepEqual(di(r[0], 'a'), ['href', 'class']);
  assert.deepEqual(di(r[0], 's'), ['"x.html"', "'b'"]);
  assert.deepEqual(di(r[0], 'n'), ['&amp;']);
  assert.deepEqual(di(r[1], 'c'), ['due -->']);
});

test('CSS: selettori fuori dalle graffe, proprietà e valori dentro', () => {
  const r = colori('css', ['.a:hover, #b {', '  color: #fff;', '  margin: 2px 0;', '}']);
  assert.deepEqual(di(r[0], 't'), ['.a', '#b']);
  assert.deepEqual(di(r[1], 'p'), ['color']);
  assert.deepEqual(di(r[1], 'n'), ['#fff']);
  assert.deepEqual(di(r[2], 'n'), ['2px', '0']);
});

test('JSON: chiavi distinte dai valori', () => {
  const [r] = colori('json', ['{"nome": "Filo", "n": -3.5, "ok": true}']);
  assert.deepEqual(di(r, 'p'), ['"nome"', '"n"', '"ok"']);
  assert.deepEqual(di(r, 's'), ['"Filo"']);
  assert.deepEqual(di(r, 'n'), ['-3.5']);
  assert.deepEqual(di(r, 'l'), ['true']);
});

test('shell, SQL, Markdown, batch, ini: le parti che si riconoscono', () => {
  const [sh] = colori('shell', ['echo "$HOME" $1 # commento']);
  assert.deepEqual(di(sh, 'v'), ['$1']);
  assert.deepEqual(di(sh, 'c'), ['# commento']);
  const [sql] = colori('sql', ["SELECT * FROM t WHERE a = 'x' -- nota"]);
  assert.deepEqual(di(sql, 'k'), ['SELECT', 'FROM', 'WHERE']);
  const md = colori('markdown', ['# Titolo', '- uno **forte** e `codice`', '```js', 'const a', '```']);
  assert.deepEqual(di(md[0], 'h'), ['# Titolo']);
  assert.deepEqual(di(md[1], 'b'), ['**forte**']);
  assert.deepEqual(di(md[3], 's'), ['const a']);
  const [bat] = colori('batch', ['@REM spiegazione']);
  assert.deepEqual(di(bat, 'c'), ['@REM spiegazione']);
  const ini = colori('ini', ['[sezione]', 'chiave = "valore" ; nota']);
  assert.deepEqual(di(ini[0], 't'), ['[sezione]']);
  assert.deepEqual(di(ini[1], 'p'), ['chiave']);
});

test('una riga lunghissima, vuota o strana non rompe niente', () => {
  for (const id of Object.keys(L.LINGUE)) {
    colori(id, ['', '   ', '"'.repeat(5), '<'.repeat(30), '/*', '`', '😀 emoji é', 'x'.repeat(20000)]);
  }
});
