// #724.1 — la chat aspetta i cambi prima di ogni turno: con il servizio dei
// cambi giù, ogni messaggio ripagava l'attesa della rete. Dopo un guasto i
// cambi di riserva arrivano subito, senza un nuovo tentativo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const archivio = {};
globalThis.chrome = {
  storage: {
    local: {
      get: async (k) => ({ [k]: archivio[k] }),
      set: async (o) => { Object.assign(archivio, o); },
    },
  },
};
let chiamate = 0;
globalThis.fetch = async () => { chiamate += 1; throw new Error('rete giù'); };

require(join(ROOT, 'src', 'main', 'services', 'fxRates.js'));
const Fx = globalThis.SN_FX;

test('col servizio dei cambi giù, il turno dopo non riprova la rete e ha già le stime', async () => {
  const primo = await Fx.get();
  assert.equal(chiamate, 1);
  assert.ok(primo.stale && primo.rates.INR, 'al primo guasto arrivano i cambi di riserva');
  const secondo = await Fx.get();
  assert.equal(chiamate, 1, 'il secondo turno ha riprovato la rete dopo un guasto appena visto');
  assert.ok(secondo.rates.INR);
});

test('un messaggio che non parla di soldi non aspetta un servizio dei cambi lento; uno che nomina una valuta sì (#3271)', async () => {
  const file = join(ROOT, 'src', 'main', 'services', 'fxRates.js');
  delete require.cache[require.resolve(file)];
  for (const k of Object.keys(archivio)) delete archivio[k];
  let sblocca;
  const lento = new Promise((ok) => { sblocca = ok; });
  globalThis.fetch = async () => { await lento; return { ok: true, json: async () => ({ base: 'EUR', date: '2026-12-25', rates: { INR: 100, USD: 1.1 } }) }; };
  require(file);
  const t0 = Date.now();
  const cambi = await globalThis.SN_FX.perMessaggio('metti il tema scuro', 60);
  assert.ok(Date.now() - t0 < 1000);
  assert.ok(cambi.stale && cambi.rates.INR, 'le stime, dichiarate tali');
  const chiesti = ['quanto fanno 3000 rupie?', 'e in dollari?', '20€ in sterline', 'cento usd'].map((t) => globalThis.SN_FX.perMessaggio(t, 1));
  await new Promise((r) => setTimeout(r, 30));
  sblocca();
  for (const c of await Promise.all(chiesti)) {
    assert.ok(!c.stale);
    assert.equal(c.rates.INR, 100, 'il cambio di oggi, aspettato');
  }
});
