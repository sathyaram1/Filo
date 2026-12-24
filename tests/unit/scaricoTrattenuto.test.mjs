// #3254 — un file che arriva mentre la scheda è in giudizio si tiene fermo: chiesto due volte potrebbe non essere più lui.

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const { trattieni } = require('../../src/main/services/scaricoTrattenuto.js');

class File extends EventEmitter {
  constructor() { super(); this.fatti = []; this.fermo = false; }
  setSavePath(p) { this.dove = p; }
  pause() { this.fermo = true; this.fatti.push('pausa'); }
  isPaused() { return this.fermo; }
  resume() { this.fermo = false; this.fatti.push('riprende'); }
  cancel() { this.fatti.push('annulla'); this.emit('done', {}, 'cancelled'); }
}

const inCartella = (fai) => {
  const cartella = mkdtempSync(path.join(cartellaTemporanea(), 'filo-trattenuto-'));
  try { fai(path.join(cartella, 'fattura.pdf')); } finally { rmSync(cartella, { recursive: true, force: true }); }
};

test('resta fermo al suo posto, e se la scheda è voluta riprende da lì', () => inCartella((dove) => {
  const f = new File();
  const t = trattieni(f, dove);
  assert.equal(f.dove, dove);
  assert.ok(existsSync(dove), 'il posto è preso: un secondo file con lo stesso nome non ci scrive sopra');
  let finito = 0;
  f.on('done', () => { finito += 1; });
  t.riprendi();
  assert.deepEqual(f.fatti, ['pausa', 'riprende']);
  assert.equal(finito, 0, 'non era finito: lo dirà lui');
}));

test('arrivato intero prima della pausa, chi lo segue da quando la scheda compare lo viene a sapere', () => inCartella((dove) => {
  const f = new File();
  const t = trattieni(f, dove);
  writeFileSync(dove, 'FATTURA');
  f.emit('done', {}, 'completed');
  const visti = [];
  f.on('done', (_e, stato) => visti.push(stato));
  t.riprendi();
  assert.deepEqual(visti, ['completed']);
  assert.equal(readFileSync(dove, 'utf8'), 'FATTURA');
}));

test('con una pubblicità non resta niente sul disco, a metà o già arrivato', () => inCartella((dove) => {
  for (const intero of [false, true]) {
    const f = new File();
    const t = trattieni(f, dove);
    if (intero) f.emit('done', {}, 'completed');
    t.butta();
    assert.ok(!existsSync(dove), intero ? 'già arrivato' : 'a metà');
    assert.equal(f.fatti.includes('annulla'), !intero);
  }
}));
