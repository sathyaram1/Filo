// #2820 — chi mostra i documenti dell'Editor sa quando cambiano: un annuncio per raffica di salvataggi della
// collezione, nessuno per le altre chiavi. Il cammino vero (la carta della home) lo prova tests/editor-dal-campo.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const EF = require(join(ROOT, 'src', 'main', 'services', 'editorFiles.js'));

test('una raffica di salvataggi della collezione dà un annuncio solo; le altre chiavi nessuno', async () => {
  const ascoltatori = [];
  const storage = { onChanged: { addListener: (fn) => ascoltatori.push(fn) } };
  let annunci = 0;
  EF.seguiCambi(() => { annunci++; }, storage);
  EF.seguiCambi(() => { annunci += 100; }, storage);
  assert.equal(ascoltatori.length, 1, 'registrato una volta sola');
  const cambia = (k) => ascoltatori[0]({ [k]: { newValue: {} } }, 'local');

  cambia('settings');
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(annunci, 0);

  cambia('filo.editor.collection');
  cambia('filo.editor.collection');
  cambia('filo.editor.collection');
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(annunci, 1);

  cambia('filo.editor.collection');
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(annunci, 2);
});
