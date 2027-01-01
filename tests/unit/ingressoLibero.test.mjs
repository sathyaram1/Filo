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

test('in lista per la rete: si rilegge ogni quarto d\'ora, e appena passata l\'ora detta dal server', () => {
  const traMinuti = (m) => I.dopoStato({ posto: 'attesa', posizione: 1, motivo: 'rete', riapreIl: new Date(ORA + m * MIN).toISOString() }, { ora: ORA });
  assert.equal(traMinuti(5).motivo, 'rete');
  assert.equal(traMinuti(5).ricontrollaTra, 5 * MIN + 30 * 1000);
  // Il posto può arrivare prima: l'owner alza il tetto per rete (#3799).
  assert.equal(traMinuti(7 * 24 * 60).azione, 'attesa');
  assert.equal(traMinuti(7 * 24 * 60).ricontrollaTra, 15 * MIN);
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

// #3460 — OpenRouter rifiuta la chiave personale: chi torna dopo una pausa richiede il posto, chi è sospeso no.
test('chiave rifiutata: il posto liberato si richiede, l\'accesso sospeso si dice, la chiave persa si rifà, senza risposta si riprova', () => {
  for (const s of [{ posto: 'no' }, { posto: 'attesa', posizione: 2 }, { posto: 'si', chiaveDaRitirare: true }]) {
    assert.deepEqual(I.dopoRifiuto(s), { azione: 'riscatta' }, JSON.stringify(s));
  }
  for (const posto of ['si', 'no']) assert.deepEqual(I.dopoRifiuto({ posto, disabled: true }), { azione: 'fermo' });
  // Il posto c'è e la chiave risulta consegnata: quella buona si è persa per strada (#3460.1).
  assert.deepEqual(I.dopoRifiuto({ posto: 'si', hasWallet: true }), { azione: 'ritira' });
  // Il server non sa dire: niente posti chiesti a caso.
  for (const s of [{ posto: 'no', configured: false }, {}, null]) {
    assert.deepEqual(I.dopoRifiuto(s), { azione: 'ritenta' }, JSON.stringify(s));
  }
  assert.deepEqual(I.dopoRiscatto({ status: 'disabled' }), { azione: 'fermo' });
});

test('frasi di chi torna e di chi è sospeso: il perché, e la strada della chiave propria', () => {
  const ritorno = I.fraseSenzaChiave({ stato: 'attesa', posizione: 2, ritorno: true });
  assert.equal(ritorno, 'Non usavi Filo da un po’ e il tuo posto si è liberato: sei in lista (posizione 2), ti avviso appena c\'è posto. Intanto puoi usare una tua chiave.');
  assert.equal(I.fraseSenzaChiave({ stato: 'fermo' }), I.FRASE_FERMO);
  assert.match(I.FRASE_FERMO, /sospeso.*tua chiave OpenRouter/);
  const ora = new Date(2026, 11, 15, 10, 0).getTime();
  assert.match(I.fraseNonAdesso(null, ora), /riprova fra poco\./);
  assert.match(I.fraseNonAdesso(ora + 30 * MIN, ora), /riprova dopo le 10:30\./);
  assert.match(I.fraseNonAdesso(ora + 23 * 60 * MIN, ora), /riprova domani dopo le 09:00\./);
});

test('frasi: una sola, con la posizione e la strada della chiave propria; senza posizione nessun numero inventato', () => {
  assert.equal(I.fraseAttesa(3), 'Filo è al completo in questo periodo: sei in lista (posizione 3), ti avviso appena c\'è posto. Intanto puoi usare una tua chiave.');
  assert.doesNotMatch(I.fraseAttesa(null), /posizione/);
  assert.equal(I.fraseSenzaChiave({ stato: 'attesa', posizione: 7 }), I.fraseAttesa(7));
  assert.equal(I.fraseSenzaChiave({ stato: 'prepara' }), I.FRASE_PREPARA);
  assert.match(I.FRASE_PREPARA, /tua chiave OpenRouter/);
  for (const f of [I.FRASE_PREPARA, I.FRASE_POSTO, I.FRASE_BENVENUTO, I.fraseAttesa(1)]) assert.doesNotMatch(f, /credit/i);
});
