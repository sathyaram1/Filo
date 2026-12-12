// #2970: l'attesa di una priorità 3 (`treAttesaMinuti`) arriva nella configurazione delle routine che il server legge,
// salvata vuota si toglie e vale la partenza; la priorità mai scritta non è lo 0 scelto, per la Gestione come per il server.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import '../../src/shared/feedbackTransitions.js';
import '../../src/shared/manageReview.js';

const require = createRequire(import.meta.url);
const Defaults = require(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main', 'services', 'defaultsStore.js'));
const T = globalThis.SN_FB_TRANSITIONS.TRE_ATTESA;
const MR = globalThis.SN_MANAGE_REVIEW;

const risposta = (fields) => ({ ok: true, status: 200, async json() { return { fields }; }, async text() { return ''; } });

async function conFetch(finto, fn) {
  const vero = global.fetch;
  global.fetch = finto;
  try { return await fn(); } finally { global.fetch = vero; }
}

test('la partenza e l’intervallo stanno in un posto solo, quello che il server incorpora', () => {
  assert.deepEqual(T, { campo: 'treAttesaMinuti', minuti: 30, min: 0, max: 1440 });
});

test('salvata, l’attesa va nella configurazione delle routine come numero; vuota il campo si cancella; riletta torna', async () => {
  const scritture = [];
  let doc = {};
  await conFetch(async (url, opts = {}) => {
    if ((opts.method || 'GET') === 'PATCH') {
      const u = new URL(String(url));
      const mask = u.searchParams.getAll('updateMask.fieldPaths');
      const body = JSON.parse(opts.body || '{}');
      scritture.push({ path: u.pathname, mask, fields: body.fields || {} });
      for (const k of mask) { if (body.fields && body.fields[k]) doc[k] = body.fields[k]; else delete doc[k]; }
    }
    return risposta(doc);
  }, async () => {
    const r = await Defaults.setRoutineCaps({ treAttesaMinuti: 45 }, 'tok');
    assert.match(scritture[0].path, /config\/routines$/);
    assert.deepEqual(scritture[0].mask, ['treAttesaMinuti']);
    const v = scritture[0].fields.treAttesaMinuti;
    assert.equal(Number(v.integerValue ?? v.doubleValue), 45);
    assert.equal(r.treAttesaMinuti, 45);
    const fuori = await Defaults.setRoutineCaps({ treAttesaMinuti: 99999 }, 'tok');
    assert.equal(fuori.treAttesaMinuti, T.max, 'fuori intervallo si riporta dentro');
    const vuota = await Defaults.setRoutineCaps({ treAttesaMinuti: false }, 'tok');
    assert.deepEqual(scritture[2].mask, ['treAttesaMinuti']);
    assert.equal(scritture[2].fields.treAttesaMinuti, undefined);
    assert.equal(vuota.treAttesaMinuti, null, 'vuota: la pagina mostra la partenza');
    await assert.rejects(Defaults.setRoutineCaps({ treAttesaMinuti: 'mezz’ora' }, 'tok'), /treAttesaMinuti/);
  });
});

test('la priorità mai scritta non è lo 0 scelto', () => {
  for (const fb of [{}, { priority: null }, { priority: '' }]) assert.equal(MR.prioritaMaiScritta(fb), true, JSON.stringify(fb));
  for (const fb of [{ priority: 0 }, { priority: 2 }, { priority: 'FENC1:illeggibile' }]) assert.equal(MR.prioritaMaiScritta(fb), false, JSON.stringify(fb));
  assert.equal(MR.priorityOf({}), 0, 'l’ordine della lista resta quello di prima');
});
