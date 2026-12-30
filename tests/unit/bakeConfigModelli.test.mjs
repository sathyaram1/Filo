// La copia di config/models dentro l'installer (#3305): fotografata dal documento vero letto da anonimo, mai scritta a
// mano; se il documento non si legge o è senza modelli la pubblicazione si ferma.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { fotografaConfigModelli, leggiConfigModelli, URL_CONFIG_MODELLI } from '../../scripts/bake-config-modelli.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { toFsValue } = require(join(ROOT, 'src', 'main', 'services', 'firestoreDoc.js'));
const Arrivo = require(join(ROOT, 'src', 'main', 'services', 'configModelliArrivo.js'));

const DOC = { models: { filo_chat: 'alfa' }, modelRegistry: { alfa: { model: 'qwen/qwen3-32b' } }, excludedProviders: ['openai'] };
const comeFirestore = (doc) => ({ fields: Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, toFsValue(v)])) });
const risposta = (status, doc = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => comeFirestore(doc) });
const senzaAttesa = async () => {};

async function inCartella(fn) {
  const dir = cartellaTemporanea('filo-bake-modelli-');
  try { return await fn(join(dir, 'config-modelli.generated.json')); } finally { togliCartella(dir); }
}

test('legge config/models senza token e scrive la copia che l\'app sa leggere', async () => {
  await inCartella(async (out) => {
    const viste = [];
    const fetchImpl = async (url, opts) => { viste.push({ url, opts }); return risposta(200, DOC); };
    const r = await fotografaConfigModelli({ out, fetchImpl, dormi: senzaAttesa });
    assert.equal(r.ok, true);
    assert.equal(viste[0].url, URL_CONFIG_MODELLI);
    assert.ok(URL_CONFIG_MODELLI.includes('/config/models?'), 'solo config/models: mai i segreti');
    assert.ok(!(viste[0].opts && viste[0].opts.headers), 'nessun token');
    assert.deepEqual(JSON.parse(readFileSync(out, 'utf8')).doc, DOC, 'l\'esclusione dei fornitori viaggia con la copia');
    assert.deepEqual(Arrivo.leggiCopia(out), DOC);
  });
});

test('un guasto di rete si ritenta; se resta, la pubblicazione ha il motivo per fermarsi', async () => {
  let n = 0;
  const attese = [];
  const r = await leggiConfigModelli({ fetchImpl: async () => { n += 1; return n < 3 ? risposta(503) : risposta(200, DOC); }, dormi: async (ms) => { attese.push(ms); } });
  assert.deepEqual(r.doc, DOC);
  assert.deepEqual(attese, [5000, 15000]);
  await inCartella(async (out) => {
    const ko = await fotografaConfigModelli({ out, fetchImpl: async () => { throw new TypeError('fetch failed'); }, dormi: senzaAttesa });
    assert.equal(ko.ok, false);
    assert.match(ko.motivo, /lettura fallita/);
  });
});

test('un documento senza catene o registro ferma la pubblicazione, e non scrive niente', async () => {
  await inCartella(async (out) => {
    const ko = await fotografaConfigModelli({ out, fetchImpl: async () => risposta(200, { provider: 'openrouter' }), dormi: senzaAttesa });
    assert.equal(ko.ok, false);
    assert.match(ko.motivo, /catene e registro/);
    assert.throws(() => readFileSync(out));
  });
});

test('un documento che non esiste non si ritenta', async () => {
  let n = 0;
  const r = await leggiConfigModelli({ fetchImpl: async () => { n += 1; return risposta(404); }, dormi: senzaAttesa });
  assert.equal(n, 1);
  assert.match(r.errore, /non esiste/);
});

test('la pubblicazione chiama la fotografia e si ferma se non riesce', () => {
  const src = readFileSync(join(ROOT, 'scripts', 'bake-default-config.mjs'), 'utf8');
  const i = src.indexOf('fotografaConfigModelli()');
  assert.ok(i > 0, 'il bake fotografa config/models');
  assert.match(src.slice(i, i + 400), /if \(!modelli\.ok\)[\s\S]*process\.exit\(1\)/);
});
