// Il deposito a sole aggiunte nel modo leggero (#1259): in memoria la forma corta, l'intero sul disco.
//
// Asserisce ciò che la Cronologia AI promette con questo modo: l'intero torna uguale dal disco (anche dopo un
// riavvio), togliere e ripulire non lasciano il testo in nessuna riga e non perdono le aggiunte arrivate a metà, il
// ciclo degli eventi resta libero mentre si ripulisce un archivio grande, e la memoria non cresce col testo intero.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import v8 from 'node:v8';
import vm from 'node:vm';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const { creaDeposito } = require('../../src/main/services/depositoAggiunte.js');

const meseDi = (r) => String(r.timestamp || '').slice(0, 7);
const leggero = (r) => ({ ...r, input: String(r.input || '').slice(0, 20) });
const ricomponi = (l, dalDisco) => ({ ...l, input: dalDisco.input });
const opzioni = (cartella) => ({ cartella, meseDi, leggero, ricomponi });

const voce = (i, mese = '2026-03', input = `ingresso lungo ${i} `.repeat(40)) => ({
  id: `v-${i}`, timestamp: `${mese}-10T10:00:00.000Z`, input, output: `risposta ${i}`,
});

async function aperto(cartella, extra = {}) {
  const d = creaDeposito({ ...opzioni(cartella), ...extra });
  await d.carica();
  return d;
}
const nuovo = () => join(cartellaTemporanea('filo-deposito-leggero-'), 'cronologia');
const suDisco = (cartella) => readdirSync(cartella).map((n) => readFileSync(join(cartella, n), 'utf8')).join('\n');

test('in memoria resta la forma leggera; l\'intero torna dal disco, anche dopo un riavvio, coi suoi aggiornamenti', async () => {
  const cartella = nuovo();
  const d = await aperto(cartella);
  for (let i = 0; i < 30; i++) d.aggiungi(voce(i, i < 15 ? '2026-02' : '2026-03'));
  d.aggiorna('v-3', { servedBy: 'Fornitore' });
  assert.equal(d.prendi('v-3').input.length, 20);
  assert.equal(d.prendi('v-3').servedBy, 'Fornitore');
  assert.deepEqual(await d.intero('v-3'), { ...voce(3, '2026-02'), servedBy: 'Fornitore' });
  // Un BOM in testa al file (scritto da un editor) non sposta la lettura per posizione.
  const file = join(cartella, '2026-03.jsonl');
  writeFileSync(file, '﻿' + readFileSync(file, 'utf8'));
  const r = await aperto(cartella);
  assert.equal(r.tutti().length, 30);
  assert.equal(r.tutti()[0].input.length, 20);
  for (const i of [0, 3, 15, 29]) assert.deepEqual(await r.intero(`v-${i}`), { ...voce(i, i < 15 ? '2026-02' : '2026-03'), ...(i === 3 ? { servedBy: 'Fornitore' } : {}) });
  const interi = await r.tuttiInteri();
  assert.deepEqual(interi.map((x) => x.id), r.tutti().map((x) => x.id));
  assert.equal(interi.find((x) => x.id === 'v-3').servedBy, 'Fornitore');
  assert.ok(interi.every((x) => x.input.length > 400));
  assert.equal(await r.intero('nessuna'), null);
  togliCartella(cartella);
});

test('togliere a pezzi: via subito dalla memoria, poi dal disco; un\'aggiunta arrivata a metà resta e si rilegge', async () => {
  const cartella = nuovo();
  const d = await aperto(cartella);
  for (let i = 0; i < 200; i++) d.aggiungi(voce(i, '2026-03', `SEGRETO-${i} `.repeat(200)));
  d.aggiorna('v-7', { servedBy: 'x' });
  const fatto = d.togliAPezzi(['v-7', 'v-8', 'inesistente']);
  assert.equal(d.prendi('v-7'), null, 'la voce sparisce dall\'elenco prima che il disco sia riscritto');
  // Arriva mentre il mese si riscrive: deve esserci dopo la rinomina, e la sua posizione deve valere.
  d.aggiungi(voce(500, '2026-03', 'arrivata a metà '.repeat(50)));
  assert.equal(await fatto, 2);
  const testo = suDisco(cartella);
  assert.ok(!testo.includes('SEGRETO-7 ') && !testo.includes('SEGRETO-8 ') && !testo.includes('"u":"v-7"'));
  assert.ok(testo.includes('SEGRETO-9 '));
  assert.equal((await d.intero('v-500')).input, 'arrivata a metà '.repeat(50));
  assert.equal((await d.intero('v-199')).input, 'SEGRETO-199 '.repeat(200));
  const r = await aperto(cartella);
  assert.equal(r.tutti().length, 199);
  assert.equal(r.prendi('v-7'), null);
  togliCartella(cartella);
});

test('riscrivere a pezzi: le righe scartate da `grezza` non si leggono, i mesi prima si saltano, il testo sparisce', async () => {
  const cartella = nuovo();
  const d = await aperto(cartella, { recenti: 5 });
  d.aggiungi(voce(1, '2026-01', 'vecchia con PRIVATO dentro'));
  for (let i = 2; i < 40; i++) d.aggiungi(voce(i, '2026-03', i % 10 === 0 ? `qui PRIVATO ${i}` : `altro ${i}`));
  d.aggiorna('v-30', { nota: 'PRIVATO anche qui' });
  const visti = [];
  const n = await d.riscriviAPezzi((r) => {
    visti.push(r.id || 'modifica');
    return JSON.stringify(r).includes('PRIVATO') ? { ...r, input: r.input && '[via]', nota: r.nota && '[via]', output: r.output } : r;
  }, { grezza: (riga) => riga.includes('PRIVATO'), dalMese: '2026-02' });
  assert.equal(n, 3);
  assert.deepEqual(visti, ['v-10', 'v-20', 'v-30', 'modifica']);
  const testo = readFileSync(join(cartella, '2026-03.jsonl'), 'utf8');
  assert.ok(!testo.includes('PRIVATO'));
  assert.ok(readFileSync(join(cartella, '2026-01.jsonl'), 'utf8').includes('PRIVATO'), 'il mese prima dell\'inizio non si tocca');
  assert.equal(d.prendi('v-30').nota, '[via]');
  assert.equal((await d.intero('v-30')).input, '[via]');
  assert.equal((await d.intero('v-20')).input, '[via]');
  assert.equal((await d.intero('v-21')).input, 'altro 21');
  togliCartella(cartella);
});

// Il tetto dei 100 ms lo prova l'app intera (tests/cronologia-ai-cancellazione.spec.mjs); qui, fra unit che corrono in
// parallelo sulla stessa macchina, il margine è più largo. Una ripulitura sincrona di 20 MB ferma per secondi.
test('mentre si ripulisce un archivio di 20 MB il ciclo degli eventi non resta fermo più di 250 ms', async () => {
  const cartella = nuovo();
  const d = await aperto(cartella);
  const pezzo = 'testo della pagina letta dal modello '.repeat(280);
  const lista = [];
  for (let i = 0; i < 2000; i++) lista.push(voce(i, '2026-03', i % 400 === 0 ? `CHAT-1259 ${pezzo}` : pezzo));
  d.aggiungiMolti(lista);
  let fermo = 0;
  let prima = Date.now();
  const battito = setInterval(() => { const ora = Date.now(); fermo = Math.max(fermo, ora - prima); prima = ora; }, 5);
  // finally: un intervallo rimasto acceso tiene vivo il processo, e senza il lavoro il file non uscirebbe mai.
  let n;
  try {
    n = await d.riscriviAPezzi((r) => (typeof r.input === 'string' && r.input.includes('CHAT-1259')
      ? { ...r, input: r.input.replace('CHAT-1259', '[chat cancellata]') } : r), { grezza: (riga) => riga.includes('CHAT-1259') });
  } finally { clearInterval(battito); }
  assert.equal(n, 5);
  assert.ok(fermo < 250, `ciclo degli eventi fermo per ${fermo} ms`);
  assert.ok(!suDisco(cartella).includes('CHAT-1259'));
  togliCartella(cartella);
});

test('molti aggiornamenti: il mese si ricompatta a pezzi senza perdere né gli aggiornamenti né l\'intero', async () => {
  const cartella = nuovo();
  const d = await aperto(cartella);
  for (let i = 0; i < 20; i++) d.aggiungi(voce(i));
  for (let k = 0; k < 10; k++) for (let i = 0; i < 20; i++) d.aggiorna(`v-${i}`, { costo: k });
  await d.inAttesa();
  const righe = readFileSync(join(cartella, '2026-03.jsonl'), 'utf8').split('\n').filter(Boolean).length;
  assert.ok(righe <= 2 * 20 + 64 + 1, `righe nel file: ${righe}`);
  assert.deepEqual(await d.intero('v-4'), { ...voce(4), costo: 9 });
  const r = await aperto(cartella);
  assert.ok(r.tutti().every((x) => x.costo === 9));
  assert.deepEqual(await r.intero('v-4'), { ...voce(4), costo: 9 });
  togliCartella(cartella);
});

test('una riga troncata dentro una lettera accentata non fa perdere alla compattazione le voci aggiunte dopo', async () => {
  const cartella = nuovo();
  mkdirSync(cartella, { recursive: true });
  const prima = [0, 1, 2].map((i) => JSON.stringify({ s: i + 1, r: voce(i) })).join('\n') + '\n';
  writeFileSync(join(cartella, '2026-03.jsonl'), Buffer.concat([
    Buffer.from(prima + '{"s":9,"r":{"id":"rotta","input":"caff'), Buffer.from([0xC3]),
  ]));
  const d = await aperto(cartella);
  for (let i = 10; i < 30; i++) d.aggiungi(voce(i));
  for (let k = 0; k < 10; k++) for (let i = 10; i < 30; i++) d.aggiorna(`v-${i}`, { costo: k });
  await d.inAttesa();
  const r = await aperto(cartella);
  for (const i of [0, 2, 10, 29]) assert.deepEqual(await r.intero(`v-${i}`), i < 10 ? voce(i) : { ...voce(i), costo: 9 });
  assert.equal(r.tutti().length, 23);
  togliCartella(cartella);
});

test('svuotare mentre una riscrittura è a metà non fa tornare il mese', async () => {
  const cartella = nuovo();
  const d = await aperto(cartella);
  for (let i = 0; i < 300; i++) d.aggiungi(voce(i, '2026-03', `pagina ${i} `.repeat(300)));
  const fatto = d.riscriviAPezzi((r) => ({ ...r, output: 'ripulita' }));
  await new Promise((ok) => setImmediate(ok));
  d.svuota();
  await fatto;
  assert.deepEqual(readdirSync(cartella).filter((n) => n.endsWith('.jsonl')), []);
  assert.equal((await aperto(cartella)).tutti().length, 0);
  togliCartella(cartella);
});

test('le riscritture del modo intero restano vietate nel modo leggero: scriverebbero la forma corta', async () => {
  const d = await aperto(nuovo());
  d.aggiungi(voce(1));
  assert.throws(() => d.togli(['v-1']), /leggero/);
  assert.throws(() => d.riscrivi((r) => ({ ...r, output: 'cambiata' })), /leggero/);
});

test('la memoria non cresce col testo intero: 40 MB su disco ne tengono in memoria una piccola parte', async () => {
  v8.setFlagsFromString('--expose_gc');
  const gc = vm.runInNewContext('gc');
  const cartella = nuovo();
  const scrittore = creaDeposito({ cartella, meseDi });
  const pezzo = 'x'.repeat(20_000);
  for (let b = 0; b < 4; b++) {
    const lista = [];
    for (let i = 0; i < 500; i++) lista.push(voce(b * 500 + i, '2026-03', pezzo + i));
    scrittore.aggiungiMolti(lista);
  }
  gc();
  const prima = process.memoryUsage().heapUsed;
  const d = await aperto(cartella);
  gc();
  const dopo = process.memoryUsage().heapUsed;
  assert.equal(d.tutti().length, 2000);
  assert.ok(dopo - prima < 8 * 1024 * 1024, `memoria per 40 MB di archivio: ${Math.round((dopo - prima) / 1024 / 1024)} MB`);
  togliCartella(cartella);
});
