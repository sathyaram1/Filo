// #3413: le copie della Gestione su disco sono righe con un id. Un giro aggiunge le sole righe cambiate, il thread non
// resta fermo a leggerle e scriverle, e un arresto a metà non perde ciò che c'era. Regole in src/main/services/copiaRighe.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { discoRighe, portachiaviDiProva } from '../helpers/discoRighe.mjs';

const { creaCopiaRighe, togliSeInChiaro } = createRequire(import.meta.url)('../../src/main/services/copiaRighe.js');

const righeDi = (n, testo = 'x') => new Map(Array.from({ length: n }, (_, i) => [`r${i}`, { _id: `r${i}`, testo: `${testo}${i}` }]));

async function scritta(n, opts) {
  const f = discoRighe(() => null, opts);
  const c = f.disco;
  const righe = righeDi(n);
  c.salva({ testa: { chi: 'o' }, righe });
  await c.scritto();
  return { f, c, righe };
}

test('si rilegge quello che si è scritto: testa, righe, aggiunte e tolte', async () => {
  const { f, c, righe } = await scritta(50);
  if (process.platform !== 'win32') assert.equal(statSync(f.file).mode & 0o777, 0o600);
  const intero = f.byte();
  righe.set('r3', { _id: 'r3', testo: 'cambiata\ncon un a capo ✨' });
  righe.set('nuova', { _id: 'nuova' });
  righe.delete('r7');
  c.salva({ testa: { chi: 'o', giro: 2 }, righe, cambiate: ['r3', 'nuova', 'r7'] });
  await c.scritto();
  assert.ok(f.byte() - intero < 300, 'solo le righe toccate');
  const v = await f.riletto();
  assert.deepEqual(v.testa, { chi: 'o', giro: 2 });
  assert.deepEqual([...v.righe].sort(), [...righe].sort());
});

test('#3790: col portachiavi nel file non si legge niente, e un riavvio ritrova tutto, aggiunte comprese', async () => {
  const { f, c, righe } = await scritta(50, { portachiavi: portachiaviDiProva });
  righe.set('r3', { testo: 'mario.bianchi@esempio.it' });
  righe.delete('r7');
  c.salva({ testa: { chi: 'owner@esempio.it' }, righe, cambiate: ['r3', 'r7'] });
  await c.scritto();
  assert.equal(f.testo().split('\n').filter(Boolean).length, 1 + 51 + 3, 'le cambiate stanno in fondo, il resto non si riscrive');
  for (const t of ['mario.bianchi', 'esempio.it', '"r3"', 'x12']) assert.ok(!f.testo().includes(t), t);
  const v = await f.riletto();
  assert.equal(v.testa.chi, 'owner@esempio.it');
  assert.deepEqual([...v.righe].sort(), [...righe].sort());

  // Un altro portachiavi non la apre: vale come nessuna copia.
  const altrove = creaCopiaRighe({ percorso: () => f.file, portachiavi: { ...portachiaviDiProva, apri: () => randomBytes(32) } });
  assert.equal(await altrove.leggi(), null);
});

test('#3790: senza un portachiavi niente va sul disco; la copia in chiaro di prima si toglie, quella cifrata resta', async () => {
  const { f } = await scritta(5, { portachiavi: { ...portachiaviDiProva, disponibile: () => false } });
  assert.equal(f.testo(), null);

  const { f: vecchia } = await scritta(5);
  togliSeInChiaro(vecchia.file);
  assert.equal(vecchia.testo(), null);
  const { f: nuova } = await scritta(5, { portachiavi: portachiaviDiProva });
  togliSeInChiaro(nuova.file);
  assert.equal((await nuova.riletto()).righe.size, 5);
});

test('due salvataggi di fila diventano una scrittura sola, con le righe di tutti e due', async () => {
  const { f, c, righe } = await scritta(10);
  righe.set('r1', { a: 1 });
  c.salva({ testa: { n: 1 }, righe, cambiate: ['r1'] });
  righe.set('r2', { a: 2 });
  c.salva({ testa: { n: 2 }, righe, cambiate: ['r2'] });
  await c.scritto();
  assert.equal(c.scritture(), 2);
  const v = await f.riletto();
  assert.deepEqual([v.testa.n, v.righe.get('r1').a, v.righe.get('r2').a], [2, 1, 2]);
});

test('una riga strappata da un arresto si salta, e la scrittura dopo non ci si attacca', async () => {
  const { f } = await scritta(10);
  appendFileSync(f.file, '\n["r1",{"testo":"mezz');
  const dopo = f.disco;
  const v = await dopo.leggi();
  assert.equal(v.righe.get('r1').testo, 'x1', 'resta quella di prima');
  v.righe.set('r2', { testo: 'dopo l\'arresto' });
  dopo.salva({ testa: { chi: 'o' }, righe: v.righe, cambiate: ['r2'] });
  await dopo.scritto();
  assert.equal((await f.riletto()).righe.get('r2').testo, 'dopo l\'arresto');
});

test('dimenticare durante una scrittura o una lettura: il file non torna, e quello dopo è di chi viene dopo', async () => {
  const { f, c, righe } = await scritta(3000);
  c.salva({ testa: { chi: 'o' }, righe });
  await new Promise((r) => setImmediate(r));
  c.togli();
  assert.equal(f.testo(), null, 'sparisce subito');
  await c.scritto();
  assert.equal(f.testo(), null, 'e non torna quando la scrittura in corso finisce');

  c.salva({ testa: { chi: 'altro' }, righe: righeDi(2) });
  await c.scritto();
  const lettura = c.leggi();
  c.togli();
  assert.equal(await lettura, null);
  c.salva({ testa: { chi: 'altro' }, righe: righeDi(2), cambiate: ['r0'] });
  await c.scritto();
  assert.equal((await f.riletto()).righe.size, 2, 'senza il file si scrive intero anche chiedendo una riga');
});

test('una lettura cominciata prima la riprende chi la chiede, una volta, e chi dimentica la butta', async () => {
  const { f } = await scritta(10);
  const c = f.disco;
  await c.scalda();
  writeFileSync(f.file, '');
  assert.equal((await c.leggi()).righe.size, 10, 'è la lettura già fatta, non una seconda');
  await c.scalda();
  assert.equal(await c.leggi(), null, 'dopo la prima richiesta non si tiene più niente da parte');

  const { f: g } = await scritta(10);
  const d = g.disco;
  await d.scalda();
  d.togli();
  assert.equal(await d.leggi(), null, 'il chiaro dimenticato non torna dalla lettura di prima');
});

test('la copia a metà lasciata da un arresto sparisce alla prima lettura, e a chi dimentica anche senza aver letto', async () => {
  const sparisce = async (f) => {
    const fine = Date.now() + 5000;
    // eslint-disable-next-line no-await-in-loop
    while (existsSync(f) && Date.now() < fine) await new Promise((r) => setTimeout(r, 5));
    return !existsSync(f);
  };
  const { f } = await scritta(5);
  const resto = `${f.file}.tmp-1-1`;
  writeFileSync(resto, '["r1",{"testo":"in chiaro"}]\n');
  const c = f.disco;
  assert.equal((await c.leggi()).righe.size, 5);
  assert.ok(await sparisce(resto), 'dopo la lettura');

  const { f: g } = await scritta(5);
  const altro = `${g.file}.tmp-1-2`;
  writeFileSync(altro, '["r1",{"testo":"in chiaro"}]\n');
  const d = g.disco;
  d.togli();
  await d.scritto();
  assert.ok(!existsSync(altro), 'all\'uscita dall\'account');
  assert.equal(g.testo(), null);
});

test('il file non cresce senza fine: oltre il doppio delle righe vive si riscrive', async () => {
  const { f, c, righe } = await scritta(20, { scartoMin: 20 });
  for (let i = 0; i < 100; i += 1) {
    righe.set('r1', { testo: `giro ${i}` });
    c.salva({ testa: { i }, righe, cambiate: ['r1'] });
    // eslint-disable-next-line no-await-in-loop
    await c.scritto();
  }
  const linee = readFileSync(f.file, 'utf8').split('\n').filter((l) => l.startsWith('[')).length;
  assert.ok(linee <= 40, `righe nel file: ${linee}`);
  const v = await f.riletto();
  assert.equal(v.righe.size, 20);
  assert.equal(v.righe.get('r1').testo, 'giro 99');
});

test('un file che non si capisce o vuoto vale come nessuna copia', async () => {
  const f = discoRighe(() => null);
  assert.equal(await f.riletto(), null);
  for (const testo of ['', '\n\n', 'non è json', '{"v":9}', '["r1",{"a":1}]\n']) {
    writeFileSync(f.file, testo);
    assert.equal(await f.riletto(), null, JSON.stringify(testo));
  }
});

test('seimila righe grosse si leggono e si scrivono senza fermare il thread', async () => {
  const f = discoRighe(() => null, { portachiavi: portachiaviDiProva });
  const righe = new Map(Array.from({ length: 6000 }, (_, i) => [`r${i}`, { testo: `${i} ${'parole di prova '.repeat(300)}` }]));
  let fermo = 0;
  let ultimo = performance.now();
  const battito = setInterval(() => { const t = performance.now(); fermo = Math.max(fermo, t - ultimo); ultimo = t; }, 1);
  const c = f.disco;
  c.salva({ testa: { chi: 'o' }, righe });
  await c.scritto();
  const v = await f.riletto();
  clearInterval(battito);
  assert.equal(v.righe.size, 6000);
  // In un colpo solo sono più di 100 ms anche su una macchina veloce.
  assert.ok(fermo < 80, `il thread è rimasto fermo ${Math.round(fermo)} ms`);
});
