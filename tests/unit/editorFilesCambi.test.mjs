// #2820 — chi mostra i documenti dell'Editor sa quando cambiano: un annuncio per raffica di salvataggi della
// collezione, nessuno per le altre chiavi; l'incognito (#2820.1) dalle scritture in memoria, col suo lato. Il cammino
// vero (la carta della home) lo prova tests/editor-dal-campo.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const EF = require(join(ROOT, 'src', 'main', 'services', 'editorFiles.js'));

test('una raffica di salvataggi della collezione dà un annuncio solo per lato; le altre chiavi nessuno', async () => {
  const ascoltatori = [];
  const scritture = [];
  const storage = { onChanged: { addListener: (fn) => ascoltatori.push(fn) } };
  const disco = { onScrittura: (fn) => scritture.push(fn) };
  const annunci = [];
  EF.seguiCambi((incognito) => { annunci.push(incognito); }, storage, disco);
  EF.seguiCambi(() => { annunci.push('doppio'); }, storage, disco);
  assert.equal(ascoltatori.length, 1, 'registrato una volta sola');
  assert.equal(scritture.length, 1, 'registrato una volta sola');
  const cambia = (k) => ascoltatori[0]({ [k]: { newValue: {} } }, 'local');
  const scrive = (k, incognito) => scritture[0]({ [k]: { oldValue: undefined, newValue: {} } }, { incognito });
  const dopo = () => new Promise((r) => setTimeout(r, 400));

  cambia('settings');
  scrive('settings', true);
  await dopo();
  assert.deepEqual(annunci, []);

  cambia('filo.editor.collection');
  cambia('filo.editor.collection');
  cambia('filo.editor.collection');
  // La scrittura normale arriva anche alle scritture: la annuncia onChanged, una volta.
  scrive('filo.editor.collection', false);
  await dopo();
  assert.deepEqual(annunci, [false]);

  cambia('filo.editor.collection');
  await dopo();
  assert.deepEqual(annunci, [false, false]);

  // In incognito onChanged tace: l'annuncio viene dalla scrittura in memoria, e solo per le finestre incognito.
  scrive('filo.editor.collection', true);
  scrive('filo.editor.collection', true);
  await dopo();
  assert.deepEqual(annunci, [false, false, true]);

  // I due lati non si coprono a vicenda nella stessa raffica.
  cambia('filo.editor.collection');
  scrive('filo.editor.collection', true);
  await dopo();
  assert.deepEqual(annunci.slice(3).sort(), [false, true]);
});
