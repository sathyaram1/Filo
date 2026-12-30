// tabs.js è diviso per compito (#3039): i metodi dei moduli di src/main/tabs/ devono stare su TabManager come se
// fossero scritti nella classe. Electron è finto: qui conta il prototipo, non la finestra.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { tmpdir } from 'node:os';
import { fileDelleSchede } from '../helpers/sorgenteSchede.mjs';

const require = createRequire(import.meta.url);
const finto = { get: (t, k) => (k in t ? t[k] : new Proxy(function () {}, finto)), apply: () => new Proxy(function () {}, finto), construct: () => new Proxy({}, finto) };
const electron = new Proxy({ app: { getPath: () => tmpdir(), on() {}, isPackaged: false, getVersion: () => '0.0.0' } }, finto);
const origLoad = Module._load;
let sostituto = null;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electron;
  if (sostituto && request === sostituto.richiesta) return sostituto.esporta;
  return origLoad.call(this, request, parent, isMain);
};
const [entrata, ...parti] = fileDelleSchede();
const { TabManager } = require(entrata);
const moduli = parti.filter((f) => basename(f) !== 'comuni.js').map((f) => ({ f: basename(f), esporta: require(f) }));

test('tabs.js aggancia i suoi moduli: ognuno porta una classe di metodi, e i metodi stanno su TabManager come nella classe', () => {
  assert.ok(moduli.length >= 10, `tabs.js aggancia ${moduli.length} moduli: la divisione non c'è più`);
  const visti = new Map();
  for (const { f, esporta } of moduli) {
    const classi = Object.values(esporta).filter((v) => typeof v === 'function' && /^class /.test(Function.prototype.toString.call(v)));
    assert.equal(classi.length, 1, `${f} esporta ${classi.length} classi: una sola, coi metodi del suo compito`);
    const nomi = Object.getOwnPropertyNames(classi[0].prototype).filter((n) => n !== 'constructor');
    assert.ok(nomi.length, `${f}: classe vuota`);
    for (const n of nomi) {
      assert.ok(!visti.has(n), `${n} sta sia in ${visti.get(n)} sia in ${f}`);
      visti.set(n, f);
      const d = Object.getOwnPropertyDescriptor(TabManager.prototype, n);
      assert.ok(d, `${f}: ${n} non è su TabManager`);
      assert.equal(d.value, classi[0].prototype[n], `${f}: TabManager.${n} non è il metodo del modulo`);
      assert.equal(d.enumerable, false, `${f}: ${n} enumerabile, a differenza di un metodo scritto nella classe`);
    }
  }
  // I cammini principali della scheda ci sono tutti, ovunque stiano.
  for (const n of ['openTab', 'closeTab', 'activate', 'navigate', 'layout', '_makeView', '_wireEvents', 'snapshot', 'restoreSession', 'runAutoTriage']) {
    assert.equal(typeof TabManager.prototype[n], 'function', `TabManager.${n} manca`);
  }
});

// In una classe il secondo metodo con lo stesso nome vince in silenzio: diviso in file, lo si scopre all'avvio.
test('un metodo scritto in due moduli ferma il caricamento di tabs.js invece di sovrascriversi', () => {
  const [primo, secondo] = moduli;
  const [Primo] = Object.values(primo.esporta);
  const [Secondo] = Object.values(secondo.esporta);
  const doppio = Object.getOwnPropertyNames(Secondo.prototype).find((n) => n !== 'constructor');
  const Finto = class extends Primo {};
  Object.defineProperty(Finto.prototype, doppio, { value() {}, writable: true, configurable: true, enumerable: false });
  sostituto = { richiesta: `./tabs/${basename(primo.f, '.js')}`, esporta: { [Object.keys(primo.esporta)[0]]: Finto } };
  delete require.cache[entrata];
  try {
    assert.throws(() => require(entrata), new RegExp(`TabManager\\.${doppio} è definito due volte`));
  } finally {
    sostituto = null;
    delete require.cache[entrata];
  }
  assert.ok(readFileSync(entrata, 'utf8').includes(`require('./tabs/${basename(primo.f, '.js')}')`), 'il modulo sostituito non è quello che tabs.js carica');
});
