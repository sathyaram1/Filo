// #1310.1: col limite di spesa del mese finito il giudizio AI dei siti smette di chiamare il modello e lo dice una volta;
// cambiato il limite riparte. L'avviso e la pagina Sicurezza: tests/safebrowse-salti-e-passaggi.spec.mjs.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SB = require('../../src/main/services/safebrowse/index.js');
const llm = require('../../src/main/services/safebrowse/llm.js');

const PAGINE = ['https://sites.google.com/view/conto-a', 'https://sites.google.com/view/conto-b', 'https://sites.google.com/view/conto-c'];

let chiamate;
let avvisi;
beforeEach(() => {
  for (const c of Object.values(SB._caches)) c.m.clear();
  SB._azzeraFermo();
  chiamate = 0;
  avvisi = [];
  SB.suGiudizioFermo((s) => avvisi.push(s));
  const limiteFinito = async () => { chiamate++; throw Object.assign(new Error('Limite di spesa mensile raggiunto.'), { code: 'LIMIT_REACHED' }); };
  SB.setProviders({ gsb: null, gsbPeek: null, rdap: null, ct: null, sandbox: null, destinazione: null, llm: (meta) => llm.judge(meta, limiteFinito) });
});

async function giudica(url) {
  SB.analyze(url, { hasPassword: true }, () => {});
  await SB._settled();
}

test('il primo rifiuto per il limite ferma il giudizio: un avviso solo, nessun\'altra chiamata al modello', async () => {
  for (const u of PAGINE) await giudica(u);
  assert.equal(chiamate, 1, 'dopo il primo rifiuto il modello non si chiama più');
  assert.equal(avvisi.length, 1);
  assert.equal(avvisi[0].fermo, true);
  assert.match(avvisi[0].frase, /^Il controllo AI dei siti è fermo fino al .+: hai raggiunto il limite di spesa del mese\./);
  assert.equal(SB.statoGiudizio().fermo, true);
  // Le altre impostazioni salvate non lo fanno ripartire; un limite diverso sì.
  SB.configure({ limiteMese: undefined, enableSandbox: false, enableNetwork: false });
  assert.equal(SB.statoGiudizio().fermo, true);
  assert.equal(avvisi.length, 1);
});

test('cambiato il limite il giudizio riparte, e la pagina che lo mostra lo sa', async () => {
  SB.configure({ limiteMese: 5, enableSandbox: false, enableNetwork: false });
  const altri = SB.activeProviders();
  assert.equal(altri.llm, false);
  SB.setProviders({ llm: (meta) => llm.judge(meta, async () => { chiamate++; throw Object.assign(new Error('x'), { code: 'LIMIT_REACHED' }); }) });
  await giudica(PAGINE[0]);
  assert.equal(SB.statoGiudizio().fermo, true);
  SB.configure({ limiteMese: 20, enableSandbox: false, enableNetwork: false });
  assert.equal(SB.statoGiudizio().fermo, false);
  assert.deepEqual(avvisi.map((a) => a.fermo), [true, false]);
  let risposte = 0;
  SB.setProviders({ llm: (meta) => llm.judge(meta, async () => { risposte++; return '{"suspicious": false}'; }) });
  await giudica(PAGINE[1]);
  assert.equal(risposte, 1);
});

test('un errore qualunque del modello non è il limite: il giudizio non si ferma', async () => {
  SB.setProviders({ llm: (meta) => llm.judge(meta, async () => { chiamate++; throw new Error('rete'); }) });
  for (const u of PAGINE) await giudica(u);
  assert.equal(chiamate, PAGINE.length);
  assert.equal(avvisi.length, 0);
  assert.equal(SB.statoGiudizio().fermo, false);
});

// Il conto dei costi come lo vede il cancello dei modelli: la spesa è oltre il limite, e conta solo se paga la chiave propria.
function contoConChi(paga) {
  const stato = { paga };
  globalThis.SN_COSTS = { monthKey: () => '2026-12', isOverLimit: async (limite) => !!limite && stato.paga === 'own' };
  return stato;
}
const limiteFinito = async () => { chiamate++; throw Object.assign(new Error('limite'), { code: 'LIMIT_REACHED' }); };

test('fermato con la chiave propria, tolta la chiave per usare i crediti di Filo: il giudizio riparte come il cancello', async (t) => {
  t.after(() => { delete globalThis.SN_COSTS; });
  const conto = contoConChi('own');
  let risposte = 0;
  const modello = async (m) => { if (conto.paga === 'own') return limiteFinito(m); risposte++; return '{"suspicious": false}'; };
  SB.configure({ runLlm: modello, limiteMese: 1, enableSandbox: false, enableNetwork: false });
  await SB.controllaFermo();
  assert.equal(SB.statoGiudizio().fermo, true);
  // Tolta la chiave: le impostazioni salvate riconfigurano, e la decisione si rifà con chi paga adesso.
  conto.paga = 'factory';
  SB.configure({ runLlm: modello, limiteMese: 1, enableSandbox: false, enableNetwork: false });
  await SB.controllaFermo();
  assert.equal(SB.statoGiudizio().fermo, false);
  assert.deepEqual(avvisi.map((a) => a.fermo), [true, false]);
  await giudica(PAGINE[0]);
  assert.equal(risposte, 1, 'il modello si chiama di nuovo');
  assert.equal(chiamate, 0);
});

test('chi paga cambia senza toccare le impostazioni: il primo sito dubbio saltato rifà la decisione', async (t) => {
  t.after(() => { delete globalThis.SN_COSTS; });
  const conto = contoConChi('own');
  SB.configure({ runLlm: limiteFinito, limiteMese: 1, enableSandbox: false, enableNetwork: false });
  await SB.controllaFermo();
  assert.equal(SB.statoGiudizio().fermo, true);
  conto.paga = 'personal';
  await giudica(PAGINE[0]);
  await new Promise((ok) => setImmediate(ok));
  assert.equal(SB.statoGiudizio().fermo, false);
  assert.equal(chiamate, 0, 'il sito saltato non ha chiamato il modello');
});

test('il cancello dice limite e il conto lo conferma: la decisione rifatta resta ferma, senza un secondo avviso', async (t) => {
  t.after(() => { delete globalThis.SN_COSTS; });
  contoConChi('own');
  SB.configure({ runLlm: limiteFinito, limiteMese: 1, enableSandbox: false, enableNetwork: false });
  await SB.controllaFermo();
  for (const u of PAGINE) await giudica(u);
  await new Promise((ok) => setImmediate(ok));
  assert.equal(SB.statoGiudizio().fermo, true);
  assert.equal(chiamate, 0);
  assert.equal(avvisi.length, 1);
});
