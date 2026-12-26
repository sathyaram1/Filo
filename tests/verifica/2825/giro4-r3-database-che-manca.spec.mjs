// Giro 4 di #2825, rilievo 3: a database cancellato e non ancora ricreato la configurazione non si è letta, e Filo si
// tiene quella che ha invece di prenderla per «l'owner non ha impostato niente». Rete finta, copie in una cartella sua.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
require('../../../src/main/services/loader.js');
const auth = require('../../../src/main/auth/google-auth.js');
const Defaults = require('../../../src/main/services/defaultsStore.js');
const FsDoc = require('../../../src/main/services/firestoreDoc.js');
const Arrivo = require('../../../src/main/services/configModelliArrivo.js');

const CHAT = globalThis.SN_CONST.ACTIONS.FILO_CHAT;
const DOC = { models: { [CHAT]: 'alfa' }, modelRegistry: { alfa: { model: 'qwen/qwen3-32b' } }, openToAll: true };
const campi = (doc) => ({ fields: Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, FsDoc.toFsValue(v)])) });
const MANCA = JSON.stringify({ error: { code: 404, status: 'NOT_FOUND', message: 'The database (default) does not exist for project filo-dev Please visit https://console.cloud.google.com/datastore/setup' } });
const buona = () => new Response(JSON.stringify(campi(DOC)), { status: 200 });
const senzaDatabase = () => new Response(MANCA, { status: 404 });

let dir; let rete; let esiti; let orig;
test.beforeEach(() => {
  dir = cartellaTemporanea('filo-2825-giro4-');
  orig = { fetch: globalThis.fetch, token: auth.getIdToken, admin: auth.isAdmin };
  const disco = join(dir, 'config-modelli.json');
  writeFileSync(disco, JSON.stringify({ v: 1, doc: { models: DOC.models, modelRegistry: DOC.modelRegistry } }));
  Arrivo._setPercorsi({ disco, installer: join(dir, 'installer.json') });
  Defaults._azzeraCopie();
  esiti = [];
  Defaults._setRiletture({ fallita: () => esiti.push('fallita'), riuscita: () => esiti.push('riuscita') });
  FsDoc._setRipiego(null);
  auth.getIdToken = async () => null;
  auth.isAdmin = () => false;
  globalThis.fetch = async () => rete();
});
test.afterEach(() => {
  globalThis.fetch = orig.fetch; auth.getIdToken = orig.token; auth.isAdmin = orig.admin;
  Arrivo._setPercorsi(null); Defaults._setRiletture(null); FsDoc._setRipiego(undefined); Defaults._azzeraCopie();
  togliCartella(dir);
});

test('r3 i modelli già letti restano quando il database non c’è, e la lettura si riprova', async () => {
  rete = buona;
  await Defaults.refresh();
  expect(Defaults.get().models[CHAT]).toBe('alfa');
  rete = senzaDatabase;
  await Defaults.refresh();
  expect(Defaults.get().models[CHAT]).toBe('alfa');
  expect(esiti.at(-1)).toBe('fallita');
});

test('r3 Filo aperto mentre il database non c’è usa la copia dei modelli che ha su disco', async () => {
  rete = senzaDatabase;
  await Defaults.refresh();
  expect(Defaults.get().models[CHAT]).toBe('alfa');
});

test('r3 una funzione aperta a tutti non risulta in pausa per una risposta che non c’è stata', async () => {
  rete = buona;
  expect(await Defaults.getApertoATutti('bacheca')).toMatchObject({ risposto: true, aperto: true });
  rete = senzaDatabase;
  expect((await Defaults.getApertoATutti('bacheca')).risposto).toBe(false);
});
