// Il tetto di spesa dei giudici per i non fidati (#1515): regole di src/shared/spesaGiudici.js, lettura e scrittura
// nel main (config/automation più il contatore del server), e le parole con cui Gestione spiega un non fidato fermo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const shared = (f) => require(join(ROOT, 'src', 'shared', f));
shared('constants.js');
shared('campoNumero.js');
shared('spesaGiudici.js');
const SG = globalThis.SN_SPESA_GIUDICI;

const ORA = Date.UTC(2026, 9, 22, 15, 30);

const FABBRICA = { tettoUsd: 2, maxCaratteri: 40000, settimanaUsd: 20 };

test('di fabbrica: 2 dollari al giorno, 40.000 caratteri e 20 dollari a settimana', () => {
  assert.deepEqual(SG.leggiImpostazioni({}), FABBRICA);
  assert.deepEqual(SG.leggiImpostazioni(null), FABBRICA);
  assert.deepEqual(SG.CAMPI, { tetto: 'judgeBudgetUsd', caratteri: 'judgeMaxChars', settimana: 'modelsWeeklyBudgetUsd' });
});

test('un valore scritto nel documento vale, uno storto torna di fabbrica', () => {
  assert.deepEqual(SG.leggiImpostazioni({ judgeBudgetUsd: 0.5, judgeMaxChars: 20000, modelsWeeklyBudgetUsd: 30 }), { tettoUsd: 0.5, maxCaratteri: 20000, settimanaUsd: 30 });
  assert.deepEqual(SG.leggiImpostazioni({ judgeBudgetUsd: 0 }), { ...FABBRICA, tettoUsd: 0 });
  assert.deepEqual(SG.leggiImpostazioni({ judgeBudgetUsd: -1, judgeMaxChars: 999999, modelsWeeklyBudgetUsd: 0 }), FABBRICA);
  assert.deepEqual(SG.leggiImpostazioni({ judgeBudgetUsd: '5', judgeMaxChars: 'tanti' }), FABBRICA);
});

// #3435: un numero che il server non dà è un trattino, e «sopra» lo dicono sia la previsione sia la spesa già fatta.
test('il budget della settimana: speso, previsto, sopra il budget, e la spesa posto per posto', () => {
  const conto = { settimana: { spesa: 6.4, minimo: false, giudicati: 100, medio: 0.064, aMonte: 1.2 }, prima: { medio: null }, proiezione: 14.93 };
  const r = SG.rigaBudget(conto, 20);
  assert.equal(`${r.speso}, ${r.previsto}`, 'Speso questa settimana: 6,40 $, previsto a domenica: 14,93 $');
  assert.equal(r.sopra, false);
  assert.match(r.dettaglio, /In 20,00 \$ stanno circa 312 segnalazioni/);
  assert.match(r.dettaglio, /tranne la commissione: questa settimana 1,20 \$/);
  assert.equal(SG.rigaBudget(conto, 10).sopra, true, 'previsto oltre');
  assert.equal(SG.rigaBudget({ ...conto, proiezione: null }, 5).sopra, true, 'già speso oltre');
  const vuoto = SG.rigaBudget(null, 20);
  assert.deepEqual([vuoto.speso, vuoto.previsto, vuoto.sopra], ['Speso questa settimana: —', 'previsto a domenica: —', false]);
  const riga = (nome, chiave, extra = {}) => ({ nome, settimana: { chiamate: 3, chiave }, ...extra });
  assert.deepEqual(SG.perPosto([riga('giudice 1', 0.8), riga('menu', 9, { suaChiave: true }), riga('giudice 2', 2), { nome: 'fermo', settimana: { chiamate: 0, chiave: 0 } }, riga('riassunto', null)]),
    ['giudice 2: 2,00 $', 'giudice 1: 0,80 $', 'riassunto: —']);
  assert.equal(SG.perPosto(undefined), null);
});

test('valida: i numeri dell\'owner come li scrive, con la frase di rifiuto e niente aggiustato in silenzio', () => {
  assert.deepEqual(SG.valida({ tettoUsd: '3,5' }), { ok: true, valori: { judgeBudgetUsd: 3.5 } });
  assert.deepEqual(SG.valida({ tettoUsd: 1.239 }), { ok: true, valori: { judgeBudgetUsd: 1.24 } });
  assert.deepEqual(SG.valida({ tettoUsd: 0 }), { ok: true, valori: { judgeBudgetUsd: 0 } });
  assert.deepEqual(SG.valida({ maxCaratteri: '60.000' }), { ok: true, valori: { judgeMaxChars: 60000 } });
  assert.deepEqual(SG.valida({ tettoUsd: null, maxCaratteri: '' }), { ok: true, valori: { judgeBudgetUsd: 2, judgeMaxChars: 40000 } });
  assert.deepEqual(SG.valida({}), { ok: true, valori: {} });

  const neg = SG.valida({ tettoUsd: -1 });
  assert.equal(neg.ok, false);
  assert.match(neg.testo, /^Tetto di spesa dei giudici: non può essere negativo\.$/);
  assert.match(SG.valida({ tettoUsd: 5000 }).testo, /al massimo 1\.000/);
  assert.match(SG.valida({ maxCaratteri: 500 }).testo, /^Lunghezza giudicata: almeno 1\.000\.$/);
  assert.match(SG.valida({ maxCaratteri: 200000 }).testo, /al massimo 130\.000/);
  assert.match(SG.valida({ maxCaratteri: '4,5' }).testo, /intero/);
  assert.match(SG.valida({ tettoUsd: 'due' }).testo, /ci vuole un numero/);
});

test('il giorno del contatore è quello di Greenwich, e riparte a mezzanotte di Greenwich', () => {
  assert.equal(SG.giorno(ORA), '2026-10-22');
  assert.equal(SG.giorno(Date.UTC(2026, 9, 22, 23, 59)), '2026-10-22');
  assert.equal(SG.prossimoGiornoMs(ORA), Date.UTC(2026, 9, 23));
});

test('spesa di oggi: un documento di ieri o assente è zero, uno non letto è ignoto', () => {
  assert.deepEqual(SG.spesaDiOggi({ giorno: '2026-10-22', spesoUsd: 1.95, prenotatoUsd: 0.1 }, ORA), { spesoUsd: 1.95, prenotatoUsd: 0.1, stimaUsd: 0.1 });
  assert.deepEqual(SG.spesaDiOggi({ giorno: '2026-10-21', spesoUsd: 7, stimaUsd: 0.3 }, ORA), { spesoUsd: 0, prenotatoUsd: 0, stimaUsd: 0.1 });
  assert.deepEqual(SG.spesaDiOggi({}, ORA), { spesoUsd: 0, prenotatoUsd: 0, stimaUsd: 0.1 });
  assert.deepEqual(SG.spesaDiOggi({ giorno: '2026-10-22', spesoUsd: -3, prenotatoUsd: 'x', stimaUsd: 'x' }, ORA), { spesoUsd: 0, prenotatoUsd: 0, stimaUsd: 0.1 });
  assert.deepEqual(SG.spesaDiOggi({ giorno: '2026-10-22', spesoUsd: 1, stimaUsd: 0.3 }, ORA), { spesoUsd: 1, prenotatoUsd: 0, stimaUsd: 0.3 });
  assert.equal(SG.spesaDiOggi(null, ORA), null);
});

// #1515.1: il server non prenota un giudizio se speso + prenotato + stima supera il tetto, quindi la spesa si ferma
// poco sotto il tetto; Gestione deve dire «raggiunto» da lì, non solo a tetto pieno.
test('tetto raggiunto con la soglia del server: spesa, prenotato e un giudizio stimato oltre il tetto', () => {
  const doc = (spesoUsd, extra = {}) => SG.spesaDiOggi(Object.assign({ giorno: '2026-10-22', spesoUsd }, extra), ORA);

  const fermo = SG.rigaSpesa(doc(1.95, { stimaUsd: 0.3 }), 2, ORA);
  assert.equal(fermo.pieno, true);
  assert.match(fermo.dettaglio, /^Tetto raggiunto\. /);
  assert.equal(SG.rigaSpesa(doc(1.75, { stimaUsd: 0.3 }), 2, ORA).pieno, true, 'con la stima a 0,30 il server si ferma già da 1,75');
  assert.equal(SG.rigaSpesa(doc(1.5, { prenotatoUsd: 0.3, stimaUsd: 0.3 }), 2, ORA).pieno, true, 'conta anche il prenotato');

  const libero = SG.rigaSpesa(doc(1.6, { stimaUsd: 0.3 }), 2, ORA);
  assert.equal(libero.pieno, false);
  assert.match(libero.dettaglio, /^Il contatore riparte da zero alle /);
  // Uguale al tetto ci sta ancora, come per il server; al milionesimo, così le somme di decimali non sbagliano.
  assert.equal(SG.rigaSpesa(doc(1.7, { stimaUsd: 0.3 }), 2, ORA).pieno, false);
  assert.equal(SG.rigaSpesa(doc(0.1, { prenotatoUsd: 0.2, stimaUsd: 0.3 }), 0.6, ORA).pieno, false);

  // Senza una stima che vale il server usa quella iniziale, e Gestione con lui.
  assert.equal(SG.rigaSpesa(doc(1.95), 2, ORA).pieno, true);
  assert.equal(SG.rigaSpesa(doc(1.95, { stimaUsd: -1 }), 2, ORA).pieno, true);
  assert.equal(SG.rigaSpesa(doc(1.9), 2, ORA).pieno, false);

  // Un tetto sotto il primo giudizio ferma tutto già a spesa zero, e non riparte a mezzanotte: niente ora promessa.
  const basso = SG.rigaSpesa(SG.spesaDiOggi({}, ORA), 0.05, ORA);
  assert.equal(basso.pieno, true);
  assert.doesNotMatch(basso.dettaglio, /\d{2}:\d{2}/);
});

test('la riga di Gestione: spesa accanto al tetto, tetto pieno detto, ignoto col trattino', () => {
  const sotto = SG.rigaSpesa({ spesoUsd: 0.42, prenotatoUsd: 0, stimaUsd: 0.1 }, 2, ORA);
  assert.equal(sotto.testo, 'Oggi: 0,42 $ su 2,00 $');
  assert.equal(sotto.pieno, false);
  assert.ok(Math.abs(sotto.quota - 0.21) < 1e-9);

  const pieno = SG.rigaSpesa({ spesoUsd: 1.95, prenotatoUsd: 0.1, stimaUsd: 0.1 }, 2, ORA);
  assert.equal(pieno.testo, 'Oggi: 1,95 $ su 2,00 $, più 0,10 $ prenotati per i giudizi in corso');
  assert.equal(pieno.pieno, true);
  assert.equal(pieno.quota, 1);
  assert.match(pieno.dettaglio, /^Tetto raggiunto\. I nuovi feedback dei non fidati aspettano te fino alle \d{2}:\d{2}\.$/);

  const zero = SG.rigaSpesa({ spesoUsd: 0, prenotatoUsd: 0, stimaUsd: 0.1 }, 0, ORA);
  assert.equal(zero.pieno, true, 'con tetto zero nessun non fidato va ai giudici');

  const ignoto = SG.rigaSpesa(null, 2, ORA);
  assert.equal(ignoto.testo, 'Oggi: — su 2,00 $');
  assert.equal(ignoto.quota, null);
});

// ── Il main: config/automation e il contatore, con un Firestore finto che applica la maschera ──
const auth = require(join(ROOT, 'src', 'main', 'auth', 'google-auth.js'));
const Defaults = require(join(ROOT, 'src', 'main', 'services', 'defaultsStore.js'));

function conFirestore(docs, fn, { contatoreGiu = false } = {}) {
  const orig = { fetch: global.fetch };
  const scritture = [];
  const fs = (v) => (typeof v === 'string' ? { stringValue: v } : Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v });
  global.fetch = async (url, opts = {}) => {
    const u = new URL(String(url));
    const percorso = decodeURIComponent(u.pathname.split('/documents/')[1] || '');
    const risposta = (status, corpo) => ({ ok: status < 300, status, async json() { return corpo; }, async text() { return JSON.stringify(corpo); } });
    if ((opts.method || 'GET') === 'PATCH') {
      const maschera = u.searchParams.getAll('updateMask.fieldPaths');
      const corpo = JSON.parse(opts.body).fields;
      scritture.push({ percorso, maschera, corpo });
      docs[percorso] = docs[percorso] || {};
      for (const k of maschera) docs[percorso][k] = Number(Object.values(corpo[k])[0]);
      return risposta(200, {});
    }
    if (percorso === 'identities/spesa-giudici' && contatoreGiu) throw new Error('rete');
    if (!(percorso in docs)) return risposta(404, {});
    const fields = {};
    for (const [k, v] of Object.entries(docs[percorso])) fields[k] = fs(v);
    return risposta(200, { fields });
  };
  Defaults._setAdesso(() => ORA);
  return Promise.resolve(fn(scritture)).finally(() => { global.fetch = orig.fetch; Defaults._setAdesso(Date.now); });
}

test('il main legge tetto, lunghezza e spesa di oggi; documento vuoto = di fabbrica e niente speso', async () => {
  await conFirestore({ 'config/automation': { enabled: 'x' } }, async () => {
    const r = await Defaults.getJudgeBudget('token');
    assert.deepEqual(r, { ...FABBRICA, spesa: { spesoUsd: 0, prenotatoUsd: 0, stimaUsd: null }, oraMs: ORA });
  });
  await conFirestore({
    'config/automation': { judgeBudgetUsd: 3, judgeMaxChars: 50000 },
    'identities/spesa-giudici': { giorno: '2026-10-22', spesoUsd: 1.25, prenotatoUsd: 0.1, stimaUsd: 0.3 },
  }, async () => {
    const r = await Defaults.getJudgeBudget('token');
    assert.deepEqual(r, { ...FABBRICA, tettoUsd: 3, maxCaratteri: 50000, spesa: { spesoUsd: 1.25, prenotatoUsd: 0.1, stimaUsd: 0.3 }, oraMs: ORA });
  });
});

test('il contatore non letto è ignoto, non zero', async () => {
  await conFirestore({ 'config/automation': {} }, async () => {
    const r = await Defaults.getJudgeBudget('token');
    assert.equal(r.spesa, null);
  }, { contatoreGiu: true });
});

test('un valore nuovo arriva in config/automation, solo nel suo campo', async () => {
  const docs = { 'config/automation': { enabled: 1 } };
  await conFirestore(docs, async (scritture) => {
    const r = await Defaults.setJudgeBudget({ tettoUsd: '1,5' }, 'token');
    assert.equal(scritture.length, 1);
    assert.equal(scritture[0].percorso, 'config/automation');
    assert.deepEqual(scritture[0].maschera, ['judgeBudgetUsd']);
    assert.deepEqual(scritture[0].corpo, { judgeBudgetUsd: { doubleValue: 1.5 } });
    assert.equal(r.tettoUsd, 1.5);
    assert.equal(r.maxCaratteri, 40000);
    assert.equal(docs['config/automation'].enabled, 1, 'gli altri campi restano');

    await Defaults.setJudgeBudget({ maxCaratteri: 60000 }, 'token');
    assert.deepEqual(scritture[1].maschera, ['judgeMaxChars']);
    assert.equal(docs['config/automation'].judgeMaxChars, 60000);
  });
});

test('un valore storto non parte e dice perché', async () => {
  await conFirestore({ 'config/automation': {} }, async (scritture) => {
    await assert.rejects(() => Defaults.setJudgeBudget({ tettoUsd: -2 }, 'token'), /non può essere negativo/);
    await assert.rejects(() => Defaults.setJudgeBudget({}, 'token'), /niente da salvare/);
    await assert.rejects(() => Defaults.setJudgeBudget({ tettoUsd: 1 }, null), /ID token admin/);
    assert.equal(scritture.length, 0);
  });
});

// ── Gestione: il non fidato fermo per tetto o lunghezza non è «in attesa del giudizio» ──
shared('feedbackTransitions.js');
shared('feedbackStatus.js');
shared('mittenti.js');
shared('feedbackThread.js');
shared('manageReview.js');
const MR = globalThis.SN_MANAGE_REVIEW;

test('Gestione spiega perché un non fidato non è stato giudicato, e come farlo giudicare', () => {
  const tetto = MR.judgesNote({ status: 'unlabeled', statusReason: 'budget_giudici', pipeline: {} });
  assert.match(tetto.text, /tetto/);
  assert.match(tetto.text, /Ri-valuta i non filtrati/);
  const lungo = MR.judgesNote({ status: 'unlabeled', statusReason: 'lunghezza_giudici', pipeline: {} });
  assert.match(lungo.text, /troppo lungo per i giudici/);
  assert.equal(MR.judgesNote({ status: 'unlabeled', pipeline: {} }).text, 'In attesa del giudizio.');
  assert.equal(MR.reasonText('budget_giudici'), 'tetto di spesa dei giudici raggiunto');
  assert.equal(MR.reasonText('lunghezza_giudici'), 'troppo lungo per i giudici');
  // Resta fra i «non filtrati»: è la strada con cui l'owner lo manda ai giudici lo stesso.
  assert.equal(MR.classifyBlock({ status: 'unlabeled', statusReason: 'budget_giudici', pipeline: {} }).reason, 'unfiltered');
});

test('ogni motivo con cui il server ferma un non fidato senza giudici Gestione lo spiega, non lo mostra grezzo', () => {
  const motivi = Object.values(SG.MOTIVI);
  assert.ok(motivi.length >= 2);
  for (const m of motivi) {
    assert.notEqual(MR.reasonText(m), m, m);
    assert.match(MR.judgesNote({ status: 'unlabeled', statusReason: m, pipeline: {} }).text, /^Non giudicato/, m);
  }
});
