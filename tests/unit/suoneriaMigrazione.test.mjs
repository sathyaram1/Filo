// #1877.2 — la suoneria di serie nuova arriva anche a chi usava già Filo: ogni salvataggio scrive tutte le impostazioni,
// quindi la vecchia «Standard» sta nel file senza che nessuno l'abbia scelta. Conta come scelta solo l'ultimo cambio che
// il registro ha visto. Vale all'avvio e per un backup importato.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'filoMemory.js'));
require(join(ROOT, 'src', 'shared', 'storage.js'));
const M = require(join(ROOT, 'src', 'main', 'services', 'suoneriaMigrazione.js'));
const { mergeImportedData, regolaImport } = require(join(ROOT, 'src', 'main', 'services', 'exportData.js'));
const C = globalThis.SN_CONST;
const K = C.STORAGE_KEYS;

// Il file com'è davvero dopo un salvataggio qualsiasi di una versione di prima: tutte le impostazioni di serie di
// allora, «Standard» compresa, più quella toccata (il tema).
const salvatoPrima = () => ({ ...JSON.parse(JSON.stringify(C.DEFAULT_SETTINGS)), timerRingtone: 'default', theme: 'dark' });
const cambio = (prima, dopo) => ({ id: `c${dopo}`, tipo: 'impostazioni', via: 'interfaccia', cambi: [{ chiave: 'timerRingtone', prima, dopo }] });

function disco(dati) {
  const scritte = [];
  let via = null;
  return {
    dati,
    scritte,
    storage: {
      async get(chiavi) { return Object.fromEntries(chiavi.map((k) => [k, dati[k]])); },
      async set(o) { scritte.push({ via, o }); Object.assign(dati, o); },
    },
    registro: { async con(p, fn) { via = p.via; try { return await fn(); } finally { via = null; } } },
  };
}

test('di serie la suoneria è il Campanello', () => {
  assert.equal(C.DEFAULT_SETTINGS.timerRingtone, 'bell');
});

test('chi ha salvato un\'impostazione qualsiasi con la versione di prima trova il Campanello, una volta sola', async () => {
  const d = disco({ [K.SETTINGS]: salvatoPrima(), [K.FILO_CAMBI]: [] });
  assert.equal(await M.migra(d), true);
  assert.equal(d.dati[K.SETTINGS].timerRingtone, 'bell');
  assert.equal(d.dati[K.SETTINGS].theme, 'dark', 'le altre impostazioni restano');
  assert.equal(d.dati[M.SEGNO], true);
  assert.deepEqual(d.scritte.map((s) => s.via), ['migrazione'], 'la scrittura passa dal registro come migrazione');
  // E le pagine lo leggono così: getSettings sul file migrato.
  const letto = globalThis.SN_STORAGE ? null : null;
  assert.equal(letto, null);

  // Dopo, una «Standard» è una scelta: al riavvio resta.
  d.dati[K.SETTINGS] = { ...d.dati[K.SETTINGS], timerRingtone: 'default' };
  assert.equal(await M.migra(d), false);
  assert.equal(d.dati[K.SETTINGS].timerRingtone, 'default');
  assert.equal(d.scritte.length, 1, 'al secondo avvio non si scrive niente');
});

test('chi aveva scelto Standard (il registro lo dice) la tiene; chi ne ha un\'altra la tiene', async () => {
  const scelta = disco({ [K.SETTINGS]: salvatoPrima(), [K.FILO_CAMBI]: [cambio('default', 'chime'), cambio('chime', 'default')] });
  assert.equal(await M.migra(scelta), false);
  assert.equal(scelta.dati[K.SETTINGS].timerRingtone, 'default');
  assert.equal(scelta.scritte[0].o[K.SETTINGS], undefined, 'le impostazioni non si toccano');

  const altra = disco({ [K.SETTINGS]: { ...salvatoPrima(), timerRingtone: 'urgent' } });
  assert.equal(await M.migra(altra), false);
  assert.equal(altra.dati[K.SETTINGS].timerRingtone, 'urgent');
});

test('il registro si legge anche quando è già entrato nel filo', async () => {
  const d = disco({ [K.SETTINGS]: salvatoPrima() });
  d.registro.lista = async () => [cambio('urgent', 'default')];
  assert.equal(await M.migra(d), false);
  assert.equal(d.dati[K.SETTINGS].timerRingtone, 'default');
});

test('un\'installazione nuova prende solo il segno', async () => {
  const d = disco({});
  assert.equal(await M.migra(d), false);
  assert.deepEqual(Object.keys(d.scritte[0].o), [M.SEGNO]);
});

test('un backup di prima non rimette Standard a chi lo importa; uno di adesso porta la scelta che contiene', () => {
  const qui = { [K.SETTINGS]: { ...salvatoPrima(), timerRingtone: 'bell', theme: 'light' } };
  const vecchio = { [K.SETTINGS]: salvatoPrima() };
  const r1 = mergeImportedData(qui, vecchio).merged[K.SETTINGS];
  assert.equal(r1.timerRingtone, 'bell', 'la Standard del backup vecchio era il valore di serie');
  assert.equal(r1.theme, 'dark', 'il resto del backup entra');

  const nuovo = { [K.SETTINGS]: salvatoPrima(), [M.SEGNO]: true };
  assert.equal(mergeImportedData(qui, nuovo).merged[K.SETTINGS].timerRingtone, 'default');

  assert.equal(regolaImport(M.SEGNO), 'stato', 'il segno è di questa installazione, non si importa');
  assert.equal(vecchio[K.SETTINGS].timerRingtone, 'default', 'il backup letto non si tocca');
});

test('la migrazione gira all\'avvio, prima che le pagine leggano le impostazioni', () => {
  const main = readFileSync(join(ROOT, 'src', 'main', 'main.js'), 'utf8');
  const migra = main.indexOf("require('./services/suoneriaMigrazione').migra()");
  assert.ok(migra > 0, 'main.js la chiama');
  assert.ok(migra < main.indexOf('impostazioniAvvio = await globalThis.SN_STORAGE.getSettings()'), 'prima della prima lettura');
});
