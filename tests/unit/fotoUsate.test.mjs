// Le foto della pagina già usate liberano la memoria senza aspettare V8 (src/main/services/fotoUsate.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { PerformanceObserver, constants } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { aspettaChe } from '../helpers/attese.mjs';

const require = createRequire(import.meta.url);
const { fotoUsata, pulizia } = require('../../src/main/services/fotoUsate.js');

test('la pulizia non butta il codice già compilato', () => {
  const codice = 'function a(x) { return x + 1 } a(1)';
  const cachedData = new vm.Script(codice, { filename: 'a.js' }).createCachedData();
  assert.equal(typeof pulizia(), 'function');
  assert.equal(new vm.Script(codice, { filename: 'a.js', cachedData }).cachedDataRejected, false);
  assert.equal(typeof globalThis.gc, 'undefined');
});

test('dopo una foto usata la memoria fuori da V8 torna libera da sola', async (t) => {
  // Conta solo la pulizia chiesta: aspettando a lungo V8 ne fa una sua, e la prova passerebbe senza Filo.
  let chieste = 0;
  const { NODE_PERFORMANCE_GC_MINOR: LEGGERA, NODE_PERFORMANCE_GC_FLAGS_FORCED: CHIESTA } = constants;
  const guarda = new PerformanceObserver((l) => { chieste += l.getEntries().filter((e) => e.detail.kind === LEGGERA && e.detail.flags & CHIESTA).length; });
  guarda.observe({ entryTypes: ['gc'] });
  t.after(() => guarda.disconnect());
  const fuori = () => process.memoryUsage().arrayBuffers;
  const prima = fuori();
  (() => { for (let i = 0; i < 4; i += 1) new Uint8Array(5 * 1024 * 1024).fill(1); })();
  // Non 20 esatti: qualche byte delle prove di prima può liberarsi nel frattempo.
  assert.ok(fuori() - prima > 19 * 1024 * 1024);
  fotoUsata();
  await aspettaChe(() => chieste > 0, { cosa: 'la pulizia dopo la foto' });
  await aspettaChe(() => fuori() - prima < 5 * 1024 * 1024, { cosa: () => `restano ${fuori() - prima} byte` });
});

test('chi fotografa le pagine lo dice', () => {
  for (const f of ['src/main/tabs/anteprime.js', 'src/main/services/fotoDellaPagina.js', 'src/main/services/miniature.js', 'src/main/shim/chrome-api.js']) {
    assert.match(readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'), /fotoUsata\(\)/, f);
  }
});
