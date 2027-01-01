// La conversione dei livelli salvati alla tabella unica (#4501): chi aveva un livello lo ritrova, e chi era su Automatico
// viene avvisato una volta che ora Filo manda da solo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'autonomia.js']) require(`../../src/shared/${f}`);
const K = globalThis.SN_CONST.STORAGE_KEYS.SETTINGS;
const { migra } = require('../../src/main/services/autonomiaMigrazione.js');

function disco(autonomia) {
  const dati = { [K]: { theme: 'dark', ...(autonomia === undefined ? {} : { autonomia }) } };
  return { dati, storage: { get: async () => structuredClone(dati), set: async (o) => { Object.assign(dati, structuredClone(o)); } } };
}
const registro = { con: (_p, fn) => fn() };

test('ogni livello salvato si ritrova, le manopole di prima spariscono, e il resto delle impostazioni non si tocca', async () => {
  const casi = { conservativo: 'conservativo', default: 'default', automatico: 'automatico', yolo: 'automatico', boh: 'default' };
  for (const [prima, dopo] of Object.entries(casi)) {
    const { dati, storage } = disco({ livello: prima, manopole: { web: 'chiede' }, fonti: { 'web:ricerca': 1 } });
    let avvisi = 0;
    const giro = () => migra({ storage, registro, avvisa: async () => { avvisi += 1; } });
    assert.equal(await giro(), true, prima);
    assert.deepEqual(dati[K], { theme: 'dark', autonomia: { livello: dopo } }, prima);
    // Una volta sola: un livello cambiato dopo resta quello scelto, e l'avviso non torna.
    dati[K].autonomia = { livello: 'conservativo' };
    assert.equal(await giro(), false);
    assert.equal(dati[K].autonomia.livello, 'conservativo');
    assert.equal(avvisi, dopo === 'automatico' ? 1 : 0, prima);
  }
});

test('chi non ha mai scelto un livello non ne riceve uno scritto', async () => {
  const { dati, storage } = disco(undefined);
  await migra({ storage, registro, avvisa: async () => assert.fail('nessun avviso') });
  assert.deepEqual(dati[K], { theme: 'dark' });
});
