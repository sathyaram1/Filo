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

// #2815.2 — Chi annota e chi rimette chiedono tutti e due qui: le due strade non possono divergere.
test('hanno la memoria solo i siti, con la stessa chiave del registro dei cambi', () => {
  const { ospiteDelSito, ospiteDelloZoom } = ZoomPerSito;
  assert.equal(ospiteDelSito('https://www.esempio.it/a?b=1'), 'esempio.it');
  assert.equal(ospiteDelSito('HTTP://esempio.it:8080/'), 'esempio.it');
  assert.equal(ospiteDelSito('https://www.esempio.it/'), ospiteDelloZoom('https://www.esempio.it/x'));
  for (const url of ['filo://newtab/', 'file:///tmp/a.html', 'data:text/html,ciao', 'about:blank', '', null, 'non un indirizzo']) {
    assert.equal(ospiteDelSito(url), '', String(url));
  }
  assert.equal(ospiteDelloZoom('filo://preferences/preferences.html'), 'filo://preferences');
});

test('tabs.js non decide da sé quali pagine hanno la memoria dello zoom', async () => {
  const { readFile } = await import('node:fs/promises');
  const sorgente = await readFile(new URL('../../src/main/tabs.js', import.meta.url), 'utf8');
  assert.doesNotMatch(sorgente, /\? *ospiteDelloZoom\(/, 'il filtro dei siti sta in ospiteDelSito');
  assert.doesNotMatch(sorgente, /function ospiteDelloZoom/);
});
