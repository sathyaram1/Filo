// #1094: la pagina Modelli e le chiamate AI rispondono subito con la copia in memoria dei predefiniti e la
// rileggono in sottofondo; la lettura del documento ha un tetto, così la rete lenta non tiene ferma nessuno.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const auth = require(join(ROOT, 'src', 'main', 'auth', 'google-auth.js'));
const Defaults = require(join(ROOT, 'src', 'main', 'services', 'defaultsStore.js'));

const risposta = (sort) => ({
  ok: true, status: 200,
  async json() { return { fields: { provider: { stringValue: 'openrouter' }, providerSort: { stringValue: sort } } }; },
  async text() { return ''; },
});

async function conRete(fetchFinto, fn) {
  const orig = { token: auth.getIdToken, admin: auth.isAdmin, signed: auth.isSignedIn, fetch: global.fetch };
  auth.getIdToken = async () => 'finto';
  auth.isAdmin = () => false;
  auth.isSignedIn = () => false;
  global.fetch = fetchFinto;
  let orologio = 10_000_000;
  Defaults._setAdesso(() => orologio);
  try {
    await fn({ avanti: (ms) => { orologio += ms; } });
  } finally {
    auth.getIdToken = orig.token; auth.isAdmin = orig.admin; auth.isSignedIn = orig.signed;
    global.fetch = orig.fetch;
    Defaults._setAdesso(null);
    Defaults._setTimeoutLettura(null);
  }
}

test('con una copia scaduta e un rinfresco che non risolve mai, la risposta arriva subito dalla copia', async () => {
  let modo = 'su';
  let rispondi = null;
  let risposto = false;
  await conRete(async () => {
    if (modo === 'su') return risposta('price');
    // La rete appesa: risponde solo quando lo dice la prova, dopo che la pagina ha già avuto la sua risposta.
    await new Promise((libera) => { rispondi = libera; });
    risposto = true;
    return risposta('price');
  }, async ({ avanti }) => {
    await Defaults.refresh();
    assert.equal(Defaults.get().providerSort, 'price', 'premessa');
    avanti(Defaults.DEFAULT_MAX_AGE_MS + 1);
    modo = 'appeso';
    // Se aspettasse il rinfresco, questa riga resterebbe ferma: la rete non risponde finché non la si libera.
    const d = await Defaults.getSubito();
    assert.equal(risposto, false, 'la pagina ha aspettato la rete invece di rispondere con la copia in memoria');
    assert.equal(d.providerSort, 'price');
    while (!rispondi) await new Promise((poi) => setTimeout(poi, 5));
    rispondi();
    await Defaults.refreshIfStale();
    assert.equal(risposto, true);
  });
});

test('il rinfresco in sottofondo avvisa chi ascolta quando la config cambia', async () => {
  let sort = 'price';
  let sblocca = null;
  await conRete(async () => {
    if (sort === 'price') return risposta('price');
    await new Promise((libera) => { sblocca = libera; });
    return risposta('latency');
  }, async ({ avanti }) => {
    await Defaults.refresh();
    const avvisi = [];
    Defaults.onChanged((d) => avvisi.push(d.providerSort));
    avanti(Defaults.DEFAULT_MAX_AGE_MS + 1);
    sort = 'latency';
    const subito = await Defaults.getSubito();
    assert.equal(subito.providerSort, 'price', 'subito la copia di prima');
    // Due aperture mentre la lettura è in volo: una lettura sola.
    await Defaults.getSubito();
    for (let i = 0; i < 20 && !sblocca; i += 1) await new Promise((r) => setTimeout(r, 5));
    assert.ok(sblocca, 'la lettura in sottofondo è partita');
    sblocca();
    for (let i = 0; i < 40 && !avvisi.length; i += 1) await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(avvisi, ['latency'], 'all’arrivo del dato nuovo chi ascolta lo sa (le pagine si aggiornano)');
    assert.equal(Defaults.get().providerSort, 'latency');
  });
});

test('una lettura appesa si ferma al tetto e non conta come lettura fatta', async () => {
  let chiamate = 0;
  await conRete((url, opts) => {
    chiamate += 1;
    return new Promise((_, rifiuta) => {
      opts && opts.signal && opts.signal.addEventListener('abort', () => rifiuta(new Error('abort')));
    });
  }, async ({ avanti }) => {
    avanti(Defaults.DEFAULT_MAX_AGE_MS * 10);
    Defaults._setTimeoutLettura(50);
    const t0 = Date.now();
    await Defaults.refreshIfStale();
    assert.ok(Date.now() - t0 < 2000, 'la lettura senza tetto restava appesa alla rete lenta');
    const prima = chiamate;
    await Defaults.refreshIfStale();
    assert.ok(chiamate > prima, 'il tentativo scaduto non rimanda la prossima lettura');
  });
  assert.ok(Defaults.TIMEOUT_LETTURA_MS >= 5000 && Defaults.TIMEOUT_LETTURA_MS <= 15000);
});
