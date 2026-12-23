// La mappa a righe sotto la cache delle risposte (#1258): un cambio accoda, una riga troncata da un arresto non si
// incolla alla successiva, il file non supera il suo tetto, e uno che non si lascia leggere non si sovrascrive.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { crea } = require(join(ROOT, 'src', 'main', 'services', 'mappaSuDisco.js'));
const dir = cartellaTemporanea('filo-mappa-su-disco-');
let n = 0;
const nuovoFile = () => join(dir, `m${++n}.jsonl`);

test('un cambio accoda una riga, e un riavvio ritrova le voci com\'erano', async () => {
  const file = nuovoFile();
  const m = crea({ file });
  await m.carica();
  m.cambia({ metti: [['a', { t: 1 }], ['b', { t: 2 }]] });
  await m.scritto();
  const prima = statSync(file).size;
  m.cambia({ metti: [['c', { t: 3 }]] });
  m.tocca('a', { usata: 9 });
  m.cambia({ togli: ['b'] });
  assert.equal(await m.scritto(), true);
  assert.ok(statSync(file).size > prima);
  assert.ok(readFileSync(file, 'utf8').startsWith(readFileSync(file, 'utf8').slice(0, prima)), 'le righe di prima restano dove sono');
  const r = crea({ file });
  await r.carica();
  assert.deepEqual(Object.fromEntries(r.voci()), { a: { t: 1, usata: 9 }, c: { t: 3 } });
});

test('una riga troncata da un arresto si scarta, e la scrittura dopo rifà il file pulito', async () => {
  const file = nuovoFile();
  writeFileSync(file, '{"k":"a","v":{"t":1}}\n{"k":"b","v":{"t"');
  const m = crea({ file });
  await m.carica();
  assert.deepEqual(Object.fromEntries(m.voci()), { a: { t: 1 } });
  m.cambia({ metti: [['c', { t: 3 }]] });
  await m.scritto();
  assert.equal(readFileSync(file, 'utf8'), '{"k":"a","v":{"t":1}}\n{"k":"c","v":{"t":3}}\n');
});

test('le righe morte non portano il file oltre il tetto: prima si riscrive con le sole vive', async () => {
  const file = nuovoFile();
  const m = crea({ file, tetto: 4000 });
  await m.carica();
  for (let i = 0; i < 200; i++) {
    m.cambia({ metti: [[`k${i}`, { testo: 'x'.repeat(100) }]], togli: i ? [`k${i - 1}`] : [] });
    await m.scritto();
    assert.ok(statSync(file).size <= 4000, `giro ${i}: ${statSync(file).size} byte`);
  }
  const r = crea({ file });
  await r.carica();
  assert.deepEqual([...r.voci()].map(([k]) => k), ['k199']);
});

test('riscrivere toglie dal file il testo delle voci tolte', async () => {
  const file = nuovoFile();
  const m = crea({ file });
  await m.carica();
  m.cambia({ metti: [['a', { t: 'segreto' }], ['b', { t: 'resta' }]] });
  await m.scritto();
  m.cambia({ togli: ['a'] });
  assert.equal(await m.riscrivi(), true);
  assert.doesNotMatch(readFileSync(file, 'utf8'), /segreto/);
  assert.match(readFileSync(file, 'utf8'), /resta/);
});

test('una mappa grande si legge e si rifà senza fermare il thread, e un cambio arrivato intanto non si perde', async () => {
  const file = nuovoFile();
  const m = crea({ file });
  await m.carica();
  // Con 6.000 la lettura d'un fiato stava a cavallo del tetto: 24.000 la fermano 300 ms, a fette restano sotto 30.
  m.cambia({ metti: Array.from({ length: 24000 }, (_, i) => [`k${i}`, { t: `${i} ${'parole di prova '.repeat(300)}` }]) });
  await m.scritto();
  let fermo = 0;
  let ultimo = performance.now();
  const battito = setInterval(() => { const t = performance.now(); fermo = Math.max(fermo, t - ultimo); ultimo = t; }, 1);
  const rifatto = m.riscrivi();
  await new Promise((r) => setTimeout(r, 5));
  m.cambia({ metti: [['k1', { t: 'nuova' }], ['zz', { t: 'arrivata' }]], togli: ['k2', 'k23999'] });
  assert.equal(await rifatto, true);
  assert.equal(await m.scritto(), true);
  const r = crea({ file });
  await r.carica();
  clearInterval(battito);
  assert.deepEqual(Object.fromEntries(r.voci()), Object.fromEntries(m.voci()));
  assert.equal(r.get('k1').t, 'nuova');
  assert.equal(r.get('k2'), undefined);
  assert.equal(r.pesoVivo(), m.pesoVivo());
  assert.ok(fermo < 80, `il thread è rimasto fermo ${Math.round(fermo)} ms`);
});

test('un file che non si lascia leggere non si sovrascrive: la sessione resta in memoria', async () => {
  const file = join(dir, 'una-cartella-al-posto-del-file');
  mkdirSync(file, { recursive: true });
  const m = crea({ file });
  await m.carica();
  m.cambia({ metti: [['a', { t: 1 }]] });
  assert.equal(await m.scritto(), false);
  assert.deepEqual(m.get('a'), { t: 1 });
  assert.ok(statSync(file).isDirectory());
});

test('alla chiusura le righe in attesa arrivano sul disco senza aspettare', async () => {
  const file = nuovoFile();
  const m = crea({ file });
  await m.carica();
  m.cambia({ metti: [['a', { t: 1 }]] });
  await m.scritto();
  m.tocca('a', { usata: 5 });
  m.chiudiSync();
  const r = crea({ file });
  await r.carica();
  assert.deepEqual(r.get('a'), { t: 1, usata: 5 });
});
