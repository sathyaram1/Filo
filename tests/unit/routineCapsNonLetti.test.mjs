// Le impostazioni del giro (bilanci, classi di rischio) non lette dal server non si
// fingono lette: «non impostato» e le partenze devono essere parole del server.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const Defaults = require(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main', 'services', 'defaultsStore.js'));

const risposta = (fields) => ({ ok: true, status: 200, async json() { return { fields }; }, async text() { return ''; } });

async function conFetch(finto, fn) {
  const vero = global.fetch;
  global.fetch = finto;
  try { return await fn(); } finally { global.fetch = vero; }
}

test('senza rete la lettura fallisce dichiarandolo, per i bilanci e per le classi', async () => {
  await import('../../src/shared/consegna.js');
  for (const leggi of [() => Defaults.getRoutineCaps('tok'), () => Defaults.getRoutineClassi('tok')]) {
    await conFetch(async () => { throw new Error('offline'); }, async () => {
      await assert.rejects(leggi, /non raggiungibili/);
    });
    await conFetch(async () => ({ ok: false, status: 503, async json() { return {}; }, async text() { return ''; } }), async () => {
      await assert.rejects(leggi, /non raggiungibili/);
    });
  }
});

test('un documento che c’è ma senza un bilancio lo dà vuoto; il giro stretto non c’è più (#2506)', async () => {
  await conFetch(async () => risposta({ cap2: { integerValue: '3' }, giroStretto: { booleanValue: true } }), async () => {
    const r = await Defaults.getRoutineCaps('tok');
    assert.equal(r.cap2, 3);
    assert.equal(r.cap3, null);
    assert.equal('giroStretto' in r, false, 'lo sostituisce la parte «verifica» della classe');
  });
});

test('le classi: senza il campo valgono le partenze, e dice che non sono scritte; una scelta scritta si legge', async () => {
  await import('../../src/shared/consegna.js');
  await conFetch(async () => risposta({ cap2: { integerValue: '3' } }), async () => {
    const r = await Defaults.getRoutineClassi('tok');
    assert.equal(r.scritte, false);
    assert.equal(r.classi.visibile.parte, 'verifica');
    assert.equal(r.classi.nascosto.cap3, 2);
  });
  const classiVerifica = { mapValue: { fields: { nascosto: { mapValue: { fields: { parte: { stringValue: 'catena' } } } } } } };
  await conFetch(async () => risposta({ classiVerifica }), async () => {
    const r = await Defaults.getRoutineClassi('tok');
    assert.equal(r.scritte, true);
    assert.equal(r.classi.nascosto.parte, 'catena');
    assert.equal(r.classi.nascosto.cap3, 2, 'un bilancio mai scritto vale la partenza');
  });
  const svuotato = { mapValue: { fields: { nascosto: { mapValue: { fields: { cap3: { nullValue: null } } } } } } };
  await conFetch(async () => risposta({ classiVerifica: svuotato }), async () => {
    assert.equal((await Defaults.getRoutineClassi('tok')).classi.nascosto.cap3, null, 'svuotato dall\'owner: vale quello generale');
  });
});

test('una scelta di classe scrive la sola foglia; un bilancio vuoto la scrive vuota; un valore storto non parte', async () => {
  await import('../../src/shared/consegna.js');
  const scritture = [];
  await conFetch(async (url, opts = {}) => {
    if ((opts.method || 'GET') === 'PATCH') scritture.push({ url: String(url), corpo: JSON.parse(opts.body) });
    return risposta({});
  }, async () => {
    const r = await Defaults.setRoutineClasse({ classe: 'nascosto', campo: 'cap3', valore: '4' }, 'tok');
    assert.deepEqual(r.scritto, { classe: 'nascosto', campo: 'cap3', valore: 4 });
    await Defaults.setRoutineClasse({ classe: 'visibile', campo: 'cap1', valore: '' }, 'tok');
    await assert.rejects(() => Defaults.setRoutineClasse({ classe: 'nascosto', campo: 'parte', valore: 'tutto' }, 'tok'), /Non salvato/);
  });
  assert.equal(scritture.length, 2);
  assert.deepEqual(new URL(scritture[0].url).searchParams.getAll('updateMask.fieldPaths'), ['classiVerifica.nascosto.cap3']);
  assert.deepEqual(scritture[0].corpo.fields.classiVerifica.mapValue.fields.nascosto.mapValue.fields.cap3, { integerValue: '4' });
  assert.deepEqual(new URL(scritture[1].url).searchParams.getAll('updateMask.fieldPaths'), ['classiVerifica.visibile.cap1']);
  // Tolta, la foglia varrebbe di nuovo la partenza: scritta vuota vale il bilancio generale, come dice la pagina.
  assert.deepEqual(scritture[1].corpo.fields.classiVerifica.mapValue.fields.visibile.mapValue.fields.cap1, { nullValue: null });
});

test('scritto ma non riletto: il salvataggio riuscito torna col valore scritto, non come un guasto', async () => {
  const scritture = [];
  await conFetch(async (url, opts = {}) => {
    if ((opts.method || 'GET') === 'PATCH') { scritture.push(String(url)); return risposta({}); }
    throw new Error('offline');
  }, async () => {
    const r = await Defaults.setRoutineCaps({ tettoVerifiche: 7 }, 'tok');
    assert.equal(r.tettoVerifiche, 7);
    const c = await Defaults.setRoutineCaps({ cap2: 4 }, 'tok');
    assert.equal(c.cap2, 4);
  });
  assert.equal(scritture.length, 2);
  assert.match(scritture[0], /tettoVerifiche/);
});
