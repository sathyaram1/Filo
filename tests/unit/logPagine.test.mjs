// #1103 — la console delle pagine si ripete in quella del main solo dai sorgenti, o con FILO_LOG_PAGINE=1 nel pacchetto:
// NODE_ENV non vale mai «production», e ogni messaggio di ogni scheda passava al main anche da chi ha installato Filo.
// Gli errori di caricamento restano sempre.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(import.meta.dirname, '..', '..');
const { acceso, ripeti } = require(join(ROOT, 'src', 'main', 'tabs', 'logPagine.js'));

function righeDi(opzioni, eventi, chi = 'tab:abc123') {
  const wc = new EventEmitter();
  const righe = [];
  const vero = console.log;
  console.log = (r) => righe.push(r);
  try {
    ripeti(wc, chi, opzioni);
    for (const e of eventi) wc.emit('console-message', e);
  } finally { console.log = vero; }
  return { righe, ascoltatori: wc.listenerCount('console-message') };
}

test('dai sorgenti la console della pagina arriva al main, col livello e il punto', () => {
  const { righe } = righeDi({ env: {}, pacchetto: false }, [
    { level: 'warning', message: 'attento', sourceId: 'https://sito.it/a.js', lineNumber: 7 },
    { level: 'info', message: 'ciao' },
  ]);
  assert.deepEqual(righe, ['[tab:abc123:warn] attento (https://sito.it/a.js:7)', '[tab:abc123:log] ciao']);
});

test('nel pacchetto non si aggancia niente, salvo FILO_LOG_PAGINE=1', () => {
  const messaggio = [{ level: 'error', message: 'rotto' }];
  assert.deepEqual(righeDi({ env: {}, pacchetto: true }, messaggio), { righe: [], ascoltatori: 0 });
  assert.equal(acceso({ env: { FILO_LOG_PAGINE: '0' }, pacchetto: true }), false);
  assert.deepEqual(righeDi({ env: { FILO_LOG_PAGINE: '1' }, pacchetto: true }, messaggio, 'popup').righe, ['[popup:error] rotto']);
});
