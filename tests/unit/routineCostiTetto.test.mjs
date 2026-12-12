// Il tetto della spesa a consumo (#3116) arriva davvero nella configurazione delle routine che il server legge: si
// scrive come numero, salvato vuoto si cancella, e riletto torna com'è.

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

test('salvato, il tetto va nella configurazione delle routine come numero; vuoto il campo si cancella; riletto torna', async () => {
  const scritture = [];
  let doc = {};
  await conFetch(async (url, opts = {}) => {
    if ((opts.method || 'GET') === 'PATCH') {
      const u = new URL(String(url));
      const mask = u.searchParams.getAll('updateMask.fieldPaths');
      const body = JSON.parse(opts.body || '{}');
      scritture.push({ path: u.pathname, mask, fields: body.fields || {} });
      for (const k of mask) { if (body.fields && body.fields[k]) doc[k] = body.fields[k]; else delete doc[k]; }
      return risposta(doc);
    }
    return risposta(doc);
  }, async () => {
    const r = await Defaults.setRoutineCaps({ costiTettoGiorno: 25 }, 'tok');
    assert.match(scritture[0].path, /config\/routines$/);
    assert.deepEqual(scritture[0].mask, ['costiTettoGiorno']);
    const v = scritture[0].fields.costiTettoGiorno;
    assert.equal(Number(v.integerValue ?? v.doubleValue), 25);
    assert.equal(r.costiTettoGiorno, 25, 'riletto dal documento, il tetto scritto torna');

    const vuoto = await Defaults.setRoutineCaps({ costiTettoGiorno: false }, 'tok');
    assert.deepEqual(scritture[1].mask, ['costiTettoGiorno']);
    assert.equal(scritture[1].fields.costiTettoGiorno, undefined, 'salvato vuoto, il campo nella maschera senza valore si cancella');
    assert.equal(vuoto.costiTettoGiorno, null);
  });
});

test('riletto: un tetto intero o decimale torna come numero, uno a zero o negativo come nessun tetto', async () => {
  await conFetch(async () => risposta({ costiTettoGiorno: { integerValue: '40' } }), async () => {
    assert.equal((await Defaults.getRoutineCaps('tok')).costiTettoGiorno, 40);
  });
  await conFetch(async () => risposta({ costiTettoGiorno: { doubleValue: 12.4 } }), async () => {
    assert.equal((await Defaults.getRoutineCaps('tok')).costiTettoGiorno, 12);
  });
  for (const v of [{ integerValue: '0' }, { integerValue: '-3' }, { stringValue: '25' }]) {
    await conFetch(async () => risposta({ costiTettoGiorno: v }), async () => {
      assert.equal((await Defaults.getRoutineCaps('tok')).costiTettoGiorno, null, JSON.stringify(v));
    });
  }
});
