// dispatch è diviso in pezzi di scripts/lib (#2491): la riga di comando li riesporta tutti, e nessun nome si perde.
// Un nome esportato da due pezzi `export *` lo scarta in silenzio, e chi lo importa da scripts/dispatch.mjs riceve undefined.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileDispatch } from '../helpers/sorgenteDispatch.mjs';

const RADICE = resolve(import.meta.dirname, '..', '..');
const LIB = join(RADICE, 'scripts', 'lib');
const PEZZI = readdirSync(LIB).filter((f) => /^dispatch-[\w-]+\.mjs$/.test(f)).sort();
const righe = (f) => readFileSync(f, 'utf8').split('\n').length;

test('dispatch.mjs riesporta ogni suo pezzo, e il sorgente intero li legge tutti', () => {
  assert.ok(PEZZI.length >= 2, PEZZI.join(', '));
  const letti = fileDispatch(RADICE).slice(1).map((f) => f.slice(LIB.length + 1)).sort();
  assert.deepEqual(letti, PEZZI);
  // Il server riconosce i pezzi dal nome (#2491.1): uno riesportato con un altro nome per lui è una libreria qualunque.
  const riesportati = [...readFileSync(join(RADICE, 'scripts', 'dispatch.mjs'), 'utf8').matchAll(/^export\s*\*\s*from\s*['"]\.\/([^'"]+)['"]/gm)].map((m) => m[1]);
  for (const r of riesportati) assert.match(r, /^lib\/dispatch-[\w-]+\.mjs$/, `${r}: un pezzo di dispatch si chiama scripts/lib/dispatch-<nome>.mjs`);
});

test('ogni nome esportato da un pezzo esce da scripts/dispatch.mjs, e da un pezzo solo', async () => {
  const intero = await import(pathToFileURL(join(RADICE, 'scripts', 'dispatch.mjs')).href);
  const dove = new Map();
  for (const p of PEZZI) {
    for (const nome of Object.keys(await import(pathToFileURL(join(LIB, p)).href))) {
      assert.ok(!dove.has(nome), `${nome} esportato da ${dove.get(nome)} e da ${p}`);
      dove.set(nome, p);
      assert.ok(nome in intero, `${nome} di ${p} non esce da scripts/dispatch.mjs`);
    }
  }
});

test('i pezzi non importano la riga di comando: il giro partirebbe a metà inizializzazione', () => {
  for (const p of PEZZI) assert.doesNotMatch(readFileSync(join(LIB, p), 'utf8'), /from '\.\.\/dispatch\.mjs'/, p);
});

test('la riga di comando e ogni pezzo stanno sotto le 1.000 righe (CLAUDE.md, «Dimensione dei file»)', () => {
  for (const f of fileDispatch(RADICE)) assert.ok(righe(f) <= 1000, `${f}: ${righe(f)} righe`);
});
