// #1540 — Nel pacchetto il debug remoto di Chromium fa uscire Filo prima di `ready`; dai sorgenti resta, perché
// Playwright lo passa a ogni prova.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { debugRemotoDaFermare } = require('../../src/main/debugRemoto.js');
const ROOT = join(import.meta.dirname, '..', '..');

const esce = (argv, altro = {}) => debugRemotoDaFermare({ argv: ['filo', ...argv], impacchettato: true, piattaforma: 'linux', ...altro });

test('dai sorgenti il debug remoto resta: le prove lo usano', () => {
  for (const a of ['--remote-debugging-port=0', '--remote-debugging-pipe']) {
    assert.equal(esce([a], { impacchettato: false }), false, a);
    assert.equal(esce([], { impacchettato: false, haSwitch: () => true }), false);
  }
});

test('nel pacchetto esce con la porta o il tubo, scritti come li legge Chromium', () => {
  for (const a of ['--remote-debugging-port=9222', '--remote-debugging-port', '-remote-debugging-port=1', '--remote-debugging-pipe']) {
    assert.equal(esce([a]), true, a);
  }
  assert.equal(esce(['/REMOTE-DEBUGGING-PORT=9222'], { piattaforma: 'win32' }), true, 'su Windows «/» e le maiuscole valgono');
  assert.equal(esce(['--Remote-Debugging-Port=9222'], { piattaforma: 'win32' }), true);
  assert.equal(esce([], { haSwitch: (o) => o === 'remote-debugging-pipe' }), true, 'un\'opzione che Chromium ha già vista');
});

test('nel pacchetto parte con le opzioni di tutti i giorni', () => {
  assert.equal(esce([]), false);
  assert.equal(esce(['--no-sandbox', 'filo://invito/abc', '/home/u/remote-debugging-port.txt']), false);
  assert.equal(esce(['--', '--remote-debugging-port=1']), false, 'dopo «--» non ci sono opzioni');
  assert.equal(esce(['/remote-debugging-port=1'], { piattaforma: 'linux' }), false, 'fuori da Windows «/» è un percorso');
  assert.equal(esce(['--remote-debugging-address=0.0.0.0']), false);
});

test('main.js chiede prima di ogni altra cosa, col vero isPackaged, ed esce', () => {
  const main = readFileSync(join(ROOT, 'src', 'main', 'main.js'), 'utf8');
  const i = main.indexOf("require('./debugRemoto').debugRemotoDaFermare(");
  assert.ok(i > 0, 'main.js non chiede più del debug remoto');
  assert.ok(i < main.indexOf('requestSingleInstanceLock') && i < main.indexOf('setPath(\'userData\''), 'la domanda va prima del lucchetto e della cartella dei dati');
  const blocco = main.slice(i, main.indexOf('return;', i));
  assert.match(blocco, /impacchettato: app\.isPackaged/);
  assert.match(blocco, /app\.commandLine\.hasSwitch/);
  assert.match(blocco, /app\.exit\(/);
});
