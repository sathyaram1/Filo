// #724.1 — la chat aspetta i cambi prima di ogni turno: con il servizio dei
// cambi giù, ogni messaggio ripagava l'attesa della rete. Dopo un guasto i
// cambi di riserva arrivano subito, senza un nuovo tentativo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

require(join(ROOT, 'src', 'shared', 'calcMarkers.js'));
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

// L'elenco delle valute è uno: quello che i conti scrivono, i prompt insegnano e i cambi di riserva portano fa aspettare
// i cambi anche alla chat.
test('ogni valuta che Filo sa scrivere o convertire è un messaggio di soldi', async () => {
  const C = globalThis.SN_CALC;
  for (const v of C.VALUTE) {
    for (const s of [v.sigla, v.sigla.toLowerCase(), ...(v.simboli || []), v.insegna].filter(Boolean)) {
      assert.ok(C.nominaValuta(`quanto fanno 50 ${s}?`), s);
      if (/^\p{L}{2,}$/u.test(s) || s.length === 1) assert.ok(C.nominaValuta(`50${s}`), `50${s}`);
    }
  }
  const sigle = new Set(C.VALUTE.map((v) => v.sigla));
  delete archivio.sn_fx_rates;
  const riserva = await Fx.get();
  assert.deepEqual(Object.keys(riserva.rates).filter((s) => !sigle.has(s)), []);
  for (const t of ['50 kr', '20 zł', '500 Kč', '3000 rubli', '10 real', '30 pesos', 'il cambio di oggi: tasso di cambio', '40 lei', '20 zlotych', 'dollari canadesi']) {
    assert.ok(C.nominaValuta(t), t);
  }
  for (const t of ['metti il tema scuro', 'quanto è il mio peso ideale', 'quando gioca il Real Madrid', 'lei chi è?', 'come alzo la leva del cambio', 'krapfen ricetta', 'timer 10 minuti']) {
    assert.ok(!C.nominaValuta(t), t);
  }
});

test('i nomi insegnati a «Spiega» e «Approfondisci» vengono dallo stesso elenco', () => {
  require(join(ROOT, 'src', 'shared', 'prompts.js'));
  const nomi = globalThis.SN_CALC.nomiInsegnati();
  assert.match(nomi, /rupie = INR, real = BRL/);
  const fonte = readFileSync(join(ROOT, 'src', 'shared', 'prompts.js'), 'utf8');
  assert.ok(!/rupie = INR/.test(fonte), 'un secondo elenco scritto a mano nei prompt');
});
