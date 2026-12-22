// #3413: la Gestione riceve righe leggere. Titolo, scheda, blocco, segno e bacheca devono restare quelli della riga
// intera, e la ricerca deve trovare anche una parola in fondo a un testo lungo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const SHARED = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared');
for (const m of ['feedback', 'feedbackThread', 'feedbackTransitions', 'feedbackStatus', 'feedbackAttese', 'manageReview', 'feedbackPublicView',
  'feedbackLive', 'manageSearch', 'righeRidotte']) require(join(SHARED, `${m}.js`));
const RR = globalThis.SN_RIGHE_RIDOTTE;
const MR = globalThis.SN_MANAGE_REVIEW;
const FB = globalThis.SN_FEEDBACK;
const LIVE = globalThis.SN_FEEDBACK_LIVE;
const S = globalThis.SN_MANAGE_SEARCH;

const lungo = (seme, n = 200) => Array.from({ length: n }, (_, i) => `${seme}${i}`).join(' ');
const intera = (extra = {}) => ({
  _id: 'a', _updateTime: 't1', _proiezione: true, seq: 5, status: 'unlabeled', clientId: 'x@y.it', text: `${lungo('parola')} zaffiro`,
  pipeline: { action: 'human_review', stage: 'l2', expectedJudges: 2, filoSummary: lungo('riassunto'), verdicts: [
    { judge: 'uno', class: 'aligned', reasoning: lungo('perche') }, { judge: 'due', class: 'design', reasoning: lungo('motivo') },
  ] },
  ...extra,
});

test('la riga leggera pesa una frazione, e ha lo stesso titolo, scheda, blocco, segno e cartellino di quella intera', () => {
  const pipeline = intera().pipeline;
  const casi = [
    ...['unlabeled', 'aligned', 'design', 'todo', 'done', 'attack', 'spam', 'archived', 'new', 'blocked'].map((status) => intera({ status })),
    intera({ pipeline: { ...pipeline, verdicts: pipeline.verdicts.slice(0, 1) } }),
    intera({ pipeline: { stage: 'L1', l1Reasons: ['linked_prior_attack'], action: 'block_attack', filoSummary: lungo('s') } }),
    intera({ pipeline: { ingresso: { classe: 'attack', breve: lungo('frase breve ma non troppo ', 12), righe: [{ etichetta: 'a', valore: lungo('v') }] }, stage: 'L1' } }),
    intera({ pipeline: { origine: { num: '#12' }, note: lungo('n') }, statusReason: 'attesa_origine' }),
    intera({ pipeline: 'FENC1:non-aperta' }),
    intera({ text: `${'x'.repeat(900)} fine` }), intera({ text: `   \n\n${lungo('a')}` }), intera({ text: `uno${' '.repeat(900)}due tre` }),
  ];
  for (const fb of casi) {
    const r = RR.riduci(fb);
    assert.equal(r._ridotta, true);
    assert.ok(JSON.stringify(r).length < JSON.stringify(fb).length);
    assert.equal(FB.fallbackName(r.text), FB.fallbackName(fb.text));
    for (const f of ['normalizeStatus', 'manageTabFor', 'classifyBlock', 'segnoFermata', 'judgesNote', 'fermatoDalSegno', 'rigiudicabile', 'segnalatoComeAttacco']) {
      assert.deepEqual(MR[f](r, {}), MR[f](fb, {}), `${f} su ${fb.status}`);
    }
    assert.deepEqual(globalThis.SN_FEEDBACK_PUBLIC_VIEW.cardFor({ ...r, text: fb.text }), globalThis.SN_FEEDBACK_PUBLIC_VIEW.cardFor(fb));
  }
  const r = RR.riduci(intera());
  assert.ok(r.text.length <= RR.TESTO_MAX && r.text.endsWith('…'), 'il taglio si vede');
  assert.ok(JSON.stringify(r).length < 1300, `${JSON.stringify(r).length} caratteri`);
});

test('una riga già corta resta lei, intera e senza segno', () => {
  const corta = intera({ text: 'breve', pipeline: { action: 'ok', verdicts: [] } });
  assert.equal(RR.riduci(corta), corta);
  assert.equal(RR.riduci(null), null);
});

test('completare rimette testo e giudizio sulla stessa riga; una riga cambiata intanto non torna indietro', () => {
  const fb = intera();
  const r = RR.riduci(fb);
  assert.equal(RR.completa(r, { ...fb, _updateTime: 't0', text: 'vecchio' }), false);
  assert.ok(r._ridotta);
  assert.equal(RR.completa(r, { _id: 'a', _updateTime: 't1', text: fb.text, pipeline: fb.pipeline }), true);
  assert.deepEqual(r, fb);
  assert.equal(RR.completa(r, fb), false, 'è già intera');
});

test('ogni campo che si accorcia si chiede, si rimette e si toglie: nessun estratto passa per il testo intero', () => {
  const fb = intera();
  const r = RR.riduci(fb);
  const accorciati = Object.keys(fb).filter((k) => r[k] !== fb[k]);
  assert.deepEqual(accorciati, [...RR.CAMPI]);
  for (const k of RR.CAMPI) assert.deepEqual(RR.interi(fb)[k], fb[k], `il main manda ${k}`);
  assert.equal(RR.completa({ ...r }, RR.interi(fb)), true);
  const sopra = { ...fb, ...RR.senzaEstratti({ ...r }) };
  assert.deepEqual(sopra, fb, 'la riga leggera sopra il documento intero non lo accorcia');
  assert.deepEqual(RR.senzaEstratti({ ...fb }), fb, 'una intera resta com\'è');
  const [ricaricata] = LIVE.ricarica([fb], [r]);
  for (const k of RR.CAMPI) assert.deepEqual(ricaricata[k], fb[k], `la ricarica tiene ${k}`);
});

test('una ricarica leggera non toglie il testo intero già in mano; il giro con la riga intera toglie il segno', () => {
  const fb = intera();
  const [stessa] = LIVE.ricarica([fb], [RR.riduci(fb)]);
  assert.deepEqual([stessa.text, stessa.pipeline, stessa._ridotta], [fb.text, fb.pipeline, undefined]);
  const nuova = intera({ _updateTime: 't2', text: `${lungo('nuova')} fine` });
  const [cambiata] = LIVE.ricarica([fb], [RR.riduci(nuova)]);
  assert.ok(cambiata._ridotta && cambiata.text.startsWith('nuova0'), 'a una versione nuova il testo vecchio non resta');
  const [dalGiro] = LIVE.applyChanges([RR.riduci(fb)], { fresh: [nuova] });
  assert.deepEqual([dalGiro.text, dalGiro._ridotta], [nuova.text, undefined]);
});

test('la ricerca nei testi a fette dà lo stesso di quella intera, e lascia respirare il main', async () => {
  const intere = Array.from({ length: 130 }, (_, i) => intera({ _id: `r${i}`, text: `${lungo('x')} ${i % 3 ? 'rubino' : 'zaffiro'}` }));
  let pause = 0;
  const fetta = { scaduta: () => true, pausa: async () => { pause += 1; } };
  assert.deepEqual(await S.nelTestoAFette(intere, 'rubino', { fetta }), S.nelTesto(intere, 'rubino'));
  assert.ok(pause >= 5, `pause: ${pause}`);
  assert.deepEqual(await S.nelTestoAFette(null, 'rubino', { fetta }), {});
});

test('la ricerca sulle righe leggere trova e ordina quello che trova sulle intere', () => {
  const intere = [
    intera({ _id: 'a', name: 'Primo' }), intera({ _id: 'b', name: 'Zaffiro nel titolo', text: 'niente' }),
    intera({ _id: 'c', name: 'Altro', text: `${lungo('x', 400)} rubino e ZAFFIRO` }), intera({ _id: 'd', name: '', text: lungo('y') }),
  ];
  const leggere = intere.map(RR.riduci);
  for (const q of ['zaffiro', 'rubino zaffiro', 'y199', 'titolo', 'assente', '  ']) {
    const testi = S.nelTesto(intere.filter((_, i) => leggere[i]._ridotta), q);
    assert.deepEqual(S.keywordSearch(leggere, q, testi), S.keywordSearch(intere, q), q);
    for (const max of [500, 1000]) assert.deepEqual(S.buildCandidates(leggere, max, testi), S.buildCandidates(intere, max), `${q} ${max}`);
  }
  assert.deepEqual(S.keywordSearch(leggere, 'zaffiro', S.nelTesto(intere, 'zaffiro')).map((r) => r.id), ['b', 'a', 'c']);
});
