// #1435 — l'Aiuto davanti a un file di codice: il prompt dice come si cambia il file (sostituzioni esatte), il
// documento del foglio resta col suo; la sidebar passa al main tipo e lingua del file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'contenutoEsterno.js'));
const PROMPTS = globalThis.SN_CONST.PROMPTS;

test('un file di codice ha il suo prompt: sostituzioni esatte, il file dentro la busta', () => {
  const p = PROMPTS.documentoEditorAiuto({ tipo: 'codice', lingua: 'Python', titolo: 'conta.py', testo: 'def conta(x):\n    return x\n' });
  assert.match(p, /file del computer scritto in Python/);
  assert.match(p, /"op":"sostituisci","cerca":/);
  assert.match(p, /File: conta\.py/);
  assert.match(p, /def conta\(x\):/);
  assert.doesNotMatch(p, /"op":"format"/, 'la formattazione del foglio non vale per il codice');
  assert.doesNotMatch(p, /target":"selection"/, 'senza selezione la riscrittura della selezione non si propone');
  const conSel = PROMPTS.documentoEditorAiuto({ tipo: 'codice', titolo: 'a.js', testo: 'let a;\n', selezione: 'let a;' });
  assert.match(conSel, /"op":"riscrivi","target":"selection"/);
});

test('il documento del foglio resta col prompt di prima', () => {
  const p = PROMPTS.documentoEditorAiuto({ titolo: 'Lettera', testo: 'Caro condominio' });
  assert.match(p, /# Il documento aperto nell'Editor/);
  assert.match(p, /"op":"format"/);
  assert.doesNotMatch(p, /sostituisci/);
});

test('la sidebar manda al main tipo e lingua del file letto dalla pagina', () => {
  const src = readFileSync(join(ROOT, 'src', 'content', 'sidebar.js'), 'utf8');
  assert.match(src, /letto\.tipo === 'codice' \? \{ tipo: 'codice', lingua: String\(letto\.lingua \|\| ''\)\.slice\(0, 40\) \}/);
});
