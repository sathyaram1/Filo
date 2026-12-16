// #453: sotto test la Notification di Electron non arriva al sistema, per tutta l'app; fuori dai test resta com'è.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { silenziaNotificheDiSistema } = createRequire(import.meta.url)('../../src/main/test-window-mode.js');

function classeFinta() {
  const chiamate = [];
  class N extends EventEmitter {
    constructor(o) { super(); this.title = o.title; this.body = o.body; }
    show() { chiamate.push(['show', this.title]); }
    close() { chiamate.push(['close', this.title]); }
    static isSupported() { return false; }
  }
  return { N, chiamate };
}

test('in modalità test show() scrive nel registro e su stderr, mai al sistema; close e clic arrivano agli ascoltatori', () => {
  const { N, chiamate } = classeFinta();
  const registro = [];
  const righe = [];
  assert.equal(silenziaNotificheDiSistema(N, { inTest: true, registro, avvisa: (r) => righe.push(r) }), true);
  assert.equal(N.isSupported(), true, 'il registro c\'è anche dove il sistema non le mostrerebbe');
  const n = new N({ title: 'Sveglia', body: 'Sono le 7' });
  const visti = [];
  n.on('click', () => visti.push('click'));
  n.on('close', () => visti.push('close'));
  n.show();
  assert.deepEqual(chiamate, [], 'la show() vera non parte');
  assert.deepEqual(registro.map(({ titolo, testo, chiusa }) => ({ titolo, testo, chiusa })), [{ titolo: 'Sveglia', testo: 'Sono le 7', chiusa: false }]);
  assert.deepEqual(righe, ['[test] notifica soppressa: Sveglia']);
  registro[0].clic();
  n.close();
  n.close();
  assert.equal(registro[0].chiusa, true);
  assert.deepEqual(visti, ['click', 'close'], 'una chiusura sola arriva a chi ascolta');
  assert.deepEqual(chiamate, []);
});

test('fuori dalla modalità test la Notification resta quella del sistema', () => {
  const { N, chiamate } = classeFinta();
  const registro = [];
  assert.equal(silenziaNotificheDiSistema(N, { inTest: false, registro }), false);
  new N({ title: 'Vera', body: 'x' }).show();
  assert.deepEqual(chiamate, [['show', 'Vera']]);
  assert.deepEqual(registro, []);
  assert.equal(N.isSupported(), false);
  assert.equal(silenziaNotificheDiSistema(null, { inTest: true }), false);
});

test('il main sostituisce la Notification di Electron nel blocco sincrono della modalità test', () => {
  const main = readFileSync(resolve(ROOT, 'src', 'main', 'main.js'), 'utf8');
  const blocco = main.indexOf("if (process.env.NODE_ENV === 'test') {");
  const chiamata = main.indexOf("silenziaNotificheDiSistema(require('electron').Notification)");
  assert.ok(blocco > 0 && chiamata > blocco, 'la chiamata sta nel blocco della modalità test');
  assert.ok(chiamata < main.indexOf('app.whenReady'), 'prima che l\'app sia pronta e mostri qualcosa');
});

// Una Notification fatta a mano (una classe con la sua show) salterebbe il registro comune: nel main la si prende da
// Electron, dove la modalità test l'ha già sostituita.
test('nel main nessuno si fa una notifica sua: la classe è quella di Electron', () => {
  const fuori = [];
  (function giro(dir) {
    for (const nome of readdirSync(dir)) {
      const p = join(dir, nome);
      if (statSync(p).isDirectory()) giro(p);
      else if (nome.endsWith('.js') && /class\s+\w*Notific\w*|NotificaDiProva/.test(readFileSync(p, 'utf8'))) {
        fuori.push(relative(ROOT, p).split(sep).join('/'));
      }
    }
  })(resolve(ROOT, 'src', 'main'));
  assert.deepEqual(fuori, []);
});
