// La memoria dello zoom per sito (#2767): un livello per host, anche il 100%, e ogni incognito con la sua.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ZoomPerSito = require('../../src/main/tabs/zoomPerSito.js');

test('un sito ritrova l\'ultimo livello dato, anche quello del 100%', () => {
  const m = ZoomPerSito.crea();
  assert.equal(m.livello('esempio.it'), null);
  m.ricorda('esempio.it', 1);
  assert.equal(m.livello('esempio.it'), 1);
  m.ricorda('esempio.it', 0);
  assert.equal(m.livello('esempio.it'), 0);
  assert.equal(m.livello('altro.it'), null);
});

test('niente host o un livello che non è un numero non si ricordano', () => {
  const m = ZoomPerSito.crea();
  m.ricorda('', 2);
  m.ricorda('esempio.it', NaN);
  m.ricorda('esempio.it', 'tanto');
  assert.equal(m.livello(''), null);
  assert.equal(m.livello('esempio.it'), null);
});

test('le finestre normali ne condividono una, ogni incognito ne ha una sua', () => {
  const incognito = ZoomPerSito.crea();
  ZoomPerSito.normale.ricorda('condiviso.it', 2);
  assert.equal(require('../../src/main/tabs/zoomPerSito.js').normale.livello('condiviso.it'), 2);
  assert.equal(incognito.livello('condiviso.it'), null);
  assert.equal(ZoomPerSito.crea().livello('condiviso.it'), null);
});
