// #3269 — cosa il turno smette di aspettare quando la corsia ha già risposto (src/main/services/comandoSubito.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { crea } = require('../../src/main/services/comandoSubito.js');
const fra = (ms, v) => new Promise((ok) => { setTimeout(() => ok(v), ms); });
const COMANDO = { chiamata: { id: 'corsia_timer' }, ricordi: false };

test('un comando riconosciuto abbandona il passo in corso e non fa partire i dopo', async () => {
  const c = crea(fra(20, COMANDO));
  const t0 = Date.now();
  assert.equal(await c.passo(() => fra(3000, 'stato'), 'ripiego'), 'ripiego');
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(c.preso(), true);
  let partito = false;
  assert.equal(await c.passo(() => { partito = true; return 1; }, 0), 0);
  assert.equal(partito, false);
});

test('un passo abbandonato che poi fallisce non fa rumore, uno in corso che fallisce sì', async () => {
  const c = crea(fra(5, COMANDO));
  assert.equal(await c.passo(() => fra(30).then(() => { throw new Error('tardi'); }), 'r'), 'r');
  await fra(50);
  await assert.rejects(crea(null).passo(async () => { throw new Error('rotto'); }, 'r'), /rotto/);
});

test('corsia spenta, incerta, caduta o lenta: la preparazione è quella di sempre', async () => {
  for (const corsia of [null, Promise.resolve(null), Promise.resolve({ chiamata: null }), fra(300, COMANDO)]) {
    const c = crea(corsia);
    assert.equal(await c.passo(() => fra(10, 'stato'), 'ripiego'), 'stato');
    assert.equal(c.preso(), false);
  }
});

test('i ricordi entrano solo con un sì della corsia: un no, un guasto o il silenzio li lasciano fuori senza aspettarli', async () => {
  const trovati = ['bottarga'];
  assert.deepEqual(await crea(fra(10, { ricordi: true })).ricordi(fra(30, trovati), 2500), trovati);
  assert.deepEqual(await crea(fra(60, { ricordi: true })).ricordi(Promise.resolve(trovati), 2500), trovati);
  assert.deepEqual(await crea(fra(60, { ricordi: false })).ricordi(Promise.resolve(trovati), 2500), []);
  assert.deepEqual(await crea(Promise.resolve(null)).ricordi(Promise.resolve(trovati), 2500), []);
  assert.deepEqual(await crea(null).ricordi(Promise.resolve(trovati), 2500), []);
  let t0 = Date.now();
  assert.deepEqual(await crea(fra(20, { ricordi: false })).ricordi(fra(3000, trovati), 2500), []);
  assert.ok(Date.now() - t0 < 1000, 'il no non aspetta la ricerca');
  // Una corsia appesa non tiene fermo il turno, e una ricerca a vuoto non aspetta la corsia.
  t0 = Date.now();
  assert.deepEqual(await crea(new Promise(() => {})).ricordi(Promise.resolve(trovati), 2500), []);
  assert.ok(Date.now() - t0 < 1500);
  t0 = Date.now();
  assert.deepEqual(await crea(fra(350, { ricordi: true })).ricordi(Promise.resolve([]), 2500), []);
  assert.ok(Date.now() - t0 < 250);
});

test('#3760: quante cose chiede il messaggio lo dice la corsia; spenta, caduta o appesa non lo dice e non ferma il turno', async () => {
  const cose = { parole: 0.01, almeno: { 2: 0.99, 3: 0.01, 4: 0.01 } };
  assert.deepEqual(await crea(fra(20, { cose })).cose(), cose);
  for (const corsia of [null, Promise.resolve(null), Promise.resolve({ chiamata: null })]) assert.equal(await crea(corsia).cose(), null);
  const t0 = Date.now();
  assert.equal(await crea(new Promise(() => {})).cose(), null);
  assert.ok(Date.now() - t0 < 1500);
});

test('la ricerca parte insieme alla corsia, e non parte senza di lei o dopo un no', async () => {
  let cercate = 0;
  const cerca = async () => { cercate += 1; return ['x']; };
  assert.deepEqual(await crea(Promise.resolve({ ricordi: false })).cerca(cerca), []);
  assert.deepEqual(await crea(null).cerca(cerca), []);
  assert.equal(cercate, 0);
  assert.deepEqual(await crea(fra(50, { ricordi: false })).cerca(cerca), ['x']);
  assert.deepEqual(await crea(Promise.resolve({ ricordi: true })).cerca(cerca), ['x']);
});

test('prima di una compattazione si sa se il messaggio è un comando', async () => {
  assert.equal(await crea(fra(20, COMANDO)).arriva(), true);
  assert.equal(await crea(Promise.resolve({ chiamata: null })).arriva(), false);
  assert.equal(await crea(null).arriva(), false);
  assert.equal(await crea(new Promise(() => {})).arriva(), false);
});
