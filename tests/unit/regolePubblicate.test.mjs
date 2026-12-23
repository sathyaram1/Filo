// #3187: l'elenco di ciò che regole:pubblica porta in produzione vive in src/shared/regolePubblicate.js, e lo usano lo
// script, l'impronta di regole.yml e il server (che dopo una fusione che lo tocca accende regole.yml).

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import * as script from '../../scripts/regole-pubblica.mjs';

createRequire(import.meta.url)('../../src/shared/regolePubblicate.js');
const R = globalThis.SN_REGOLE_PUBBLICATE;
const firebaseJson = JSON.parse(readFileSync(new URL('../../firebase.json', import.meta.url), 'utf8'));

test('le voci di firebase.json di Filo: regole, indici, storage, pagina e configurazione', () => {
  assert.deepEqual(R.vociPubblicate(firebaseJson).sort(),
    ['.firebaserc', 'firebase.json', 'firestore.indexes.json', 'firestore.rules', 'site/approvazioni', 'storage.rules'].sort());
});

test('lo script di pubblicazione usa la stessa regola, non una copia', () => {
  assert.equal(script.fileDaPubblicare, R.fileDaPubblicare);
  assert.equal(script.vociPubblicate, R.vociPubblicate);
  assert.equal(script.CONFIGURAZIONE, R.CONFIGURAZIONE);
});

test('una fusione che tocca un file pubblicato lo dice, una che non lo tocca no', () => {
  const voci = R.vociPubblicate(firebaseJson);
  assert.equal(R.toccaIPubblicati(['src/x.js', 'firestore.rules'], voci), true);
  assert.equal(R.toccaIPubblicati(['firestore.indexes.json'], voci), true);
  assert.equal(R.toccaIPubblicati(['site/approvazioni/app.js'], voci), true);
  assert.equal(R.toccaIPubblicati(['site/approvazioni/sotto/pagina.html'], voci), true);
  assert.equal(R.toccaIPubblicati(['firebase.json'], voci), true);
  assert.equal(R.toccaIPubblicati(['src/x.js', 'tests/unit/firestoreRules.test.mjs'], voci), false);
  // Un prefisso che non è una cartella, o un nascosto che la pagina ignora, non è pubblicato.
  assert.equal(R.toccaIPubblicati(['site/approvazioni-vecchie/a.html', 'firestore.rules.bak'], voci), false);
  assert.equal(R.toccaIPubblicati(['site/approvazioni/.bozza'], voci), false);
  assert.equal(R.toccaIPubblicati([], voci), false);
  assert.equal(R.toccaIPubblicati(null, voci), false);
});

test('percorsi scritti in modi diversi valgono lo stesso', () => {
  assert.equal(R.toccaIPubblicati(['./firestore.rules'], ['firestore.rules']), true);
  assert.equal(R.toccaIPubblicati(['site\\approvazioni\\a.js'], ['./site/approvazioni/']), true);
});
