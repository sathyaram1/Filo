// L'ingresso senza invito (#3148 § 4), src/shared/ingressoLibero.js: cosa fa l'app con le risposte di walletRedeem {} e
// di walletState, quando ricontrolla (mai a ogni chiamata), e le frasi di chi aspetta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/ingressoLibero.js');
const I = globalThis.SN_INGRESSO_LIBERO;
const ORA = Date.parse('2026-12-15T10:00:00Z');
const MIN = 60 * 1000;

test('riscatto: la chiave si salva, la lista si ricontrolla ogni quarto d\'ora, già dentro vuol dire ritirare la chiave', () => {
  assert.deepEqual(I.dopoRiscatto({ status: 'ok', key: 'sk', pseudonym: 'p' }), { azione: 'salva' });
  assert.deepEqual(I.dopoRiscatto({ status: 'attesa', posizione: 4, motivo: 'pieno' }, { ora: ORA }),
    { azione: 'attesa', posizione: 4, motivo: 'pieno', riapreIl: null, ricontrollaTra: 15 * MIN });
  assert.deepEqual(I.dopoRiscatto({ status: 'already_in' }), { azione: 'ritira' });
  // Un ok senza chiave non è un ingresso.
  assert.equal(I.dopoRiscatto({ status: 'ok' }).azione, 'ritenta');
});

test('in lista per la rete: si richiede dopo l\'ora detta dal server, non prima', () => {
  const riapre = '2026-12-15T13:00:00Z';
  const d = I.dopoRiscatto({ status: 'attesa', posizione: 1, motivo: 'rete', riapreIl: riapre }, { ora: ORA });
  assert.equal(d.motivo, 'rete');
  assert.equal(d.ricontrollaTra, Date.parse(riapre) - ORA + 30 * 1000);
});

test('errori del server o della rete: si ritenta presto, poi ogni quarto d\'ora; mai a ogni chiamata', () => {
  for (const status of ['provider_error', 'not_configured', 'internal', undefined]) {
    assert.equal(I.dopoRiscatto({ status }).azione, 'ritenta');
  }
  assert.equal(I.dopoRiscatto({ status: 'internal' }, { tentativi: 0 }).ricontrollaTra, MIN);
  assert.equal(I.dopoRiscatto({ status: 'internal' }, { tentativi: 1 }).ricontrollaTra, 5 * MIN);
  assert.equal(I.dopoRiscatto({ status: 'internal' }, { tentativi: 9 }).ricontrollaTra, 15 * MIN);
  assert.ok(Math.min(...I.RITENTA_MS) >= MIN);
});

test('stato mentre si aspetta: posto arrivato con la chiave da ritirare → si richiede; ancora in lista → si aspetta', () => {
  assert.deepEqual(I.dopoStato({ posto: 'si', chiaveDaRitirare: true, configured: true }), { azione: 'riscatta' });
  assert.deepEqual(I.dopoStato({ posto: 'si', hasWallet: true, chiaveDaRitirare: false }), { azione: 'ritira' });
  assert.deepEqual(I.dopoStato({ posto: 'si', disabled: true }), { azione: 'fermo' });
  assert.equal(I.dopoStato({ posto: 'attesa', posizione: 2, motivo: 'pieno' }, { ora: ORA }).azione, 'attesa');
  assert.equal(I.dopoStato({ posto: 'no' }).azione, 'riscatta');
  // La rete riaperta non fa entrare da sola: si rifà la richiesta.
  assert.equal(I.dopoStato({ posto: 'attesa', motivo: 'rete' }, { ora: ORA }).azione, 'riscatta');
  assert.equal(I.dopoStato(null).azione, 'ritenta');
  assert.equal(I.dopoStato({ configured: false }).azione, 'ritenta');
});

test('frasi: una sola, con la posizione e la strada della chiave propria; senza posizione nessun numero inventato', () => {
  assert.equal(I.fraseAttesa(3), 'Filo è al completo in questo periodo: sei in lista (posizione 3), ti avviso appena c\'è posto. Intanto puoi usare una tua chiave.');
  assert.doesNotMatch(I.fraseAttesa(null), /posizione/);
  assert.equal(I.fraseSenzaChiave({ stato: 'attesa', posizione: 7 }), I.fraseAttesa(7));
  assert.equal(I.fraseSenzaChiave({ stato: 'prepara' }), I.FRASE_PREPARA);
  assert.match(I.FRASE_PREPARA, /tua chiave OpenRouter/);
  for (const f of [I.FRASE_PREPARA, I.FRASE_POSTO, I.FRASE_BENVENUTO, I.fraseAttesa(1)]) assert.doesNotMatch(f, /credit/i);
});
