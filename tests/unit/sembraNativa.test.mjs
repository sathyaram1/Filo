// I sostituti di Filo nel mondo della pagina non si tradiscono negli errori (#1616.1): ogni sorgente iniettato è firmato
// e pulisci toglie dallo stack i passi firmati, tenendo il nativo in cima e chi ha chiamato. Regole in
// src/preload/sembraNativa.js; la prova nella pagina vera sta in tests/pagina-come-chrome.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { SORGENTE, PULISCI, MARCA, firmato } = require('../../src/preload/sembraNativa.js');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('ogni sorgente che il preload mette nel mondo della pagina passa da firmato', () => {
  const dir = join(ROOT, 'src', 'preload');
  const scoperti = [];
  // I preload che non stanno in una pagina dei siti: lì non c'è nessuno da cui nascondersi.
  const NON_DEI_SITI = new Set(['strumenti-sviluppo.js']); // la finestra degli strumenti per sviluppatori (#981)
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js') && !NON_DEI_SITI.has(x))) {
    const testo = readFileSync(join(dir, f), 'utf8');
    for (const m of testo.matchAll(/\.executeJavaScript\(\s*([^\s(]+)/g)) {
      if (!/firmato$/.test(m[1])) scoperti.push(`${f}: ${m[0]}`);
    }
  }
  assert.deepEqual(scoperti, []);
});

test('la firma è un nome a caso che non dice niente di Filo, uguale in pulisci', () => {
  assert.match(MARCA, /^v[a-z0-9]{10}$/);
  assert.ok(firmato('1+1').endsWith(`\n//# sourceURL=${MARCA}`));
  assert.ok(PULISCI.includes(JSON.stringify(MARCA)));
  assert.ok(SORGENTE.startsWith(PULISCI), 'chi usa maschera ha anche pulisci');
});

// Una pagina in un contesto a sé: il sostituto di toString firmato, la pagina col suo indirizzo.
function pagina() {
  const ctx = vm.createContext({});
  vm.runInContext(firmato(`${SORGENTE}\nmascheraToString();\nthis.conn = maschera(function connect(id) { if (typeof id !== 'string') throw new TypeError('senza id'); return 1; }, function connect() {}, 'connect');`), ctx);
  vm.runInContext(`
    function chiamaToString() { try { Function.prototype.toString.call(1); } catch (e) { return e.stack; } }
    function chiamaConn() { try { conn(); } catch (e) { return e.stack; } }
    function profondo(n) { return n ? profondo(n - 1) : chiamaToString(); }
  `, ctx, { filename: 'https://sito.test/pagina.js' });
  return ctx;
}

test('l\'errore del nativo dietro un sostituto: il nativo in cima, poi chi ha chiamato, niente di firmato', () => {
  const ctx = pagina();
  const righe = vm.runInContext('chiamaToString()', ctx).split('\n');
  assert.equal(righe[0], 'TypeError: Function.prototype.toString requires that \'this\' be a Function');
  assert.match(righe[1], /^ {4}at \w+\.toString \(<anonymous>\)$/);
  assert.match(righe[2], /^ {4}at chiamaToString \(https:\/\/sito\.test\/pagina\.js:\d+:\d+\)$/);
  assert.ok(!righe.some((r) => r.includes(MARCA)), righe.join('\n'));
});

test('l\'errore lanciato dal sostituto stesso parte da chi ha chiamato', () => {
  const righe = vm.runInContext('chiamaConn()', pagina()).split('\n');
  assert.equal(righe[0], 'TypeError: senza id');
  assert.match(righe[1], /^ {4}at chiamaConn \(https:\/\/sito\.test\/pagina\.js:\d+:\d+\)$/);
  assert.ok(!righe.some((r) => r.includes(MARCA)), righe.join('\n'));
});

// #798.7 — Un sostituto nato nella pagina e messo in un riquadro ha il prototipo del nativo del riquadro: chiesto al
// riquadro, è una funzione sua. Una regola sola per la guardia, i riquadri vuoti e le sonde.
test('travesti dà al sostituto lunghezza e prototipo del nativo, anche di un\'altra finestra', () => {
  const { TRAVESTI } = require('../../src/preload/sembraNativa.js');
  const casa = vm.createContext({});
  const travesti = vm.runInContext(`${TRAVESTI}; travesti`, casa);
  const riquadro = vm.createContext({});
  const nativo = vm.runInContext('Array.prototype.splice', riquadro);
  const m = vm.runInContext('({ splice() {} }).splice', casa);
  travesti(m, nativo);
  assert.equal(Object.getPrototypeOf(m), vm.runInContext('Function.prototype', riquadro));
  assert.equal(m.length, nativo.length);
  assert.ok(vm.runInContext('(f) => f instanceof Function', riquadro)(m));
  // Senza un nativo vero (un modello qualunque) tiene il suo prototipo: resta una funzione.
  const n = vm.runInContext('(function nuova() {})', casa);
  travesti(n, { length: 3 });
  assert.equal(n.length, 3);
  assert.equal(typeof n.call, 'function');
  const G = require('../../src/preload/fingerprint-guard.js');
  const { buildRiquadriVuotiSource } = require('../../src/preload/riquadri-vuoti.js');
  for (const s of [SORGENTE, G.buildGuardSource(1, 1, 'x'), buildRiquadriVuotiSource(['function (w) {}'])]) assert.ok(s.includes(TRAVESTI));
  for (const f of ['fingerprint-guard.js', 'riquadri-vuoti.js']) {
    assert.doesNotMatch(readFileSync(join(ROOT, 'src', 'preload', f), 'utf8'), /setPrototypeOf|'length', \{/, `${f}: travestimento scritto a mano`);
  }
});

test('in fondo a una ricorsione lo stack resta pieno fino al limite, con i passi della pagina', () => {
  const righe = vm.runInContext('profondo(30)', pagina()).split('\n');
  assert.equal(righe.length, 11, righe.join('\n'));
  assert.match(righe[2], /at chiamaToString/);
  assert.ok(righe.slice(3).every((r) => /^ {4}at profondo \(https:\/\/sito\.test/.test(r)), righe.join('\n'));
});
