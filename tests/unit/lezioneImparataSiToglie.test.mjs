// #1835 (#592.5) — la × di «Ho imparato» toglie la lezione anche dopo che il riordino l'ha riscritta con parole sue o
// l'ha unita ad altro (#1835.1: la riga torna a dire il resto), e una lezione già tolta dall'utente si riconosce.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(root, 'src', 'shared', 'constants.js'));
require(join(root, 'src', 'shared', 'quaderno.js'));
require(join(root, 'src', 'shared', 'filoMemory.js'));

const Q = globalThis.SN_QUADERNO;
const M = globalThis.SN_FILO_MEMORY;

function disco() {
  const store = {};
  globalThis.chrome = {
    storage: {
      local: {
        async get(key) { return { [key]: store[key] === undefined ? undefined : JSON.parse(JSON.stringify(store[key])) }; },
        async set(obj) { for (const [k, v] of Object.entries(obj)) store[k] = JSON.parse(JSON.stringify(v)); },
      },
    },
  };
}

async function compatta(uscita) {
  const memory = await M.getMemory();
  const buf = await M.getLessonsBuffer();
  const meta = await M.getFonti();
  const { rif } = Q.perCompattatore(memory, meta, buf);
  const letto = Q.leggiCompattatore(M.parseCompactorOutput(uscita), { rif, meta, tolte: meta.nascoste, ora: '2026-12-05T10:00:00.000Z' });
  await M.applicaCompattazione({ patch: letto.patch, righe: letto.righe, usate: buf });
}

async function lezione(testo, fonti = ['ev-1']) {
  await M.appendLesson(testo, { fonti });
  const buf = await M.getLessonsBuffer();
  const l = buf[buf.length - 1];
  return { ts: l.ts, text: l.text };
}

test('riscritta dal riordino con parole sue, anche in due righe, la lezione si toglie tutta', async () => {
  disco();
  await M.setMemory({ PROFILO: 'Vive a Torino', PREFERENZE: '' });
  const l = await lezione('L\'utente si chiama Anna ed è un\'insegnante.');
  await compatta('PROFILO:\nVive a Torino (fonti: R1)\nAnna (fonti: L1)\nInsegna alle medie. (fonti: L1)');
  assert.ok(await M.hideLine({ lezione: l }, { fonti: ['ev-1'] }));
  assert.equal((await M.getMemory()).PROFILO, 'Vive a Torino');
  // Rimessa dal quaderno, torna con la sua origine: la × la ritrova ancora.
  const { nascoste } = await M.getFonti();
  for (const n of nascoste) await M.restoreHidden(n.id);
  assert.match((await M.getMemory()).PROFILO, /Anna/);
  assert.ok(await M.hideLine({ lezione: l }));
  assert.equal((await M.getMemory()).PROFILO, 'Vive a Torino');
});

test('una riga che ha unito la lezione a quello che c\'era non si toglie per lei', async () => {
  disco();
  await M.setMemory({ PROFILO: 'Vive a Torino', PREFERENZE: '' });
  const l = await lezione('L\'utente è un\'insegnante.');
  await compatta('PROFILO:\nInsegnante, vive a Torino (fonti: R1, L1)');
  assert.equal(await M.hideLine({ lezione: l }), null);
  assert.equal((await M.getMemory()).PROFILO, 'Insegnante, vive a Torino');
  assert.equal(await M.lezioneGiaTolta(l), false, 'è ancora nel profilo: non è «già tolta»');
});

test('l\'origine passa di riordino in riordino', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const l = await lezione('L\'utente è vegetariano.');
  await compatta('PREFERENZE:\nÈ vegetariano (fonti: L1)');
  await M.appendLesson('L\'utente ama il cinema.', { fonti: ['ev-2'] });
  await compatta('PREFERENZE:\nNon mangia carne (fonti: R1)\nAma il cinema (fonti: L1)');
  assert.ok(await M.hideLine({ lezione: l }));
  assert.equal((await M.getMemory()).PREFERENZE, 'Ama il cinema');
});

test('già tolta dall\'utente, tra le nascoste o cancellata per sempre, la lezione si riconosce', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const a = await lezione('L\'utente è vegetariano.');
  const idA = await M.hideLine({ lezione: a });
  assert.equal(await M.hideLine({ lezione: a }), null);
  assert.equal(await M.lezioneGiaTolta(a), true);
  await M.forgetHiddenForever(idA);
  assert.equal(await M.lezioneGiaTolta(a), true, 'cancellata per sempre: resta l\'impronta, non il testo');
  assert.ok(!JSON.stringify(await M.getFonti()).includes('vegetariano'));

  const b = await lezione('L\'utente ama il cinema.', ['ev-2']);
  await compatta('PREFERENZE:\nAppassionato di film (fonti: L1)');
  const riga = (await M.getMemory()).PREFERENZE;
  await M.hideLine({ modulo: 'PREFERENZE', riga });
  assert.equal(await M.lezioneGiaTolta(b), true, 'tolta la riga nata da lei, dal quaderno');
  assert.equal(await M.lezioneGiaTolta({ ts: b.ts, text: 'altro' }), false);
});
