// Unit test della vista pubblica dei feedback (#583):
// src/shared/feedbackPublicView.js — chi ha una scheda leggibile da chiunque,
// con quali campi dentro, e cosa va scritto o tolto per tenerla in pari.
//
// È la decisione che sostituisce il filtro lato pagina della bacheca: prima
// "filtrato" voleva dire solo "non disegnato", e il documento intero era già
// arrivato sul computer di chi guardava. Qui si decide PRIMA, dove lo status
// si può leggere davvero, e quello che non passa non viene mai pubblicato.
//
// Senza il fix questo file non esiste: il test è rosso perché il modulo manca.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
require(join(ROOT, 'src', 'shared', 'feedbackPublicView.js'));
const V = globalThis.SN_FEEDBACK_PUBLIC_VIEW;

// Un fix chiuso, uscito in produzione, mai toccato dalla sicurezza.
const PULITO = {
  _id: 'fb-1',
  name: 'Migliorata la cattura schermo',
  text: 'TESTO-GREZZO',
  url: 'https://esempio.invalid/pagina-privata',
  userAgent: 'Mozilla/5.0 (chissà chi)',
  images: ['https://storage.invalid/uno.png'],
  notes: 'FENC1:report-per-owner',
  clientId: 'tester@example.com',
  clientIdHash: 'a'.repeat(32),
  userNote: 'Ora la cattura prende anche la barra.',
  priority: 3,
  status: 'done',
  statusPublic: 'closed',
  resolvedInVersion: '0.2.70',
  createdAt: '2026-06-20T10:00:00Z',
  resolvedAt: '2026-06-22T10:00:00Z',
  seq: 42,
  subSeq: 0,
};

test('la scheda porta i campi pubblici e NIENTE altro', () => {
  const card = V.cardFor(PULITO);
  assert.ok(card, 'un fix chiuso e pulito deve avere una scheda');
  assert.equal(card.name, 'Migliorata la cattura schermo');
  assert.equal(card.seq, 42);
  assert.equal(card.status, 'done');
  assert.equal(card.statusPublic, 'closed');
  assert.equal(card.resolvedInVersion, '0.2.70');
  assert.equal(card.userNote, 'Ora la cattura prende anche la barra.');
  // L'impronta è di QUESTA scheda, non dell'installazione: senza l'id della
  // scheda dentro, due fix della stessa persona porterebbero lo stesso valore e
  // chiunque legge la bacheca potrebbe raggrupparli.
  const CIH = require(join(ROOT, 'src', 'shared', 'feedbackClientIdHash.js'));
  assert.equal(card.clientIdTag, CIH.cardTagSync('fb-1', 'a'.repeat(32)));
  assert.notEqual(card.clientIdTag, 'a'.repeat(32));
  assert.notEqual(
    card.clientIdTag,
    V.cardFor({ ...PULITO, _id: 'fb-2' }).clientIdTag,
    'due schede della stessa installazione non devono portare la stessa impronta',
  );

  // Quello che NON deve uscire: è il cuore del feedback #583.
  for (const vietato of ['text', 'url', 'userAgent', 'images', 'files', 'notes',
    'clientId', 'clientIdHash', 'priority', 'pipeline', 'title', 'reviewComment']) {
    assert.ok(!(vietato in card), `"${vietato}" non deve finire nella scheda pubblica`);
  }
  // Nessun campo fuori dall'elenco, nemmeno uno aggiunto in futuro al doc.
  for (const k of Object.keys(card)) {
    assert.ok(V.CARD_FIELDS.includes(k), `campo "${k}" fuori dall'allowlist`);
  }
});

test('col titolo ripulito dal server la scheda porta quello, anche quando si pubblica dalla lista (#3794)', () => {
  const fb = { ...PULITO, name: 'Mario Rossi perde le schede', titoloPubblico: 'Schede perse' };
  assert.equal(V.cardFor(fb).name, 'Schede perse');
  assert.equal(V.cardFor(dallaLista(fb)).name, 'Schede perse');
});

// Com'è un documento per chi pubblica: solo i campi che il giro generale chiede.
function dallaLista(fb) {
  require(join(ROOT, 'src', 'shared', 'feedback.js'));
  const { CAMPI_LISTA } = globalThis.SN_FEEDBACK;
  return Object.fromEntries(Object.entries(fb).filter(([k]) => k === '_id' || CAMPI_LISTA.includes(k)));
}

test('#3790: il riservato di una sessione non ha scheda e perde quella che aveva; quello di un utente la tiene', () => {
  const sessione = { ...PULITO, clientId: 'local:claude', senderProof: 'admin' };
  for (const status of ['done', 'archived']) {
    const uscita = { _id: 'fb-1', ...V.cardFor({ ...sessione, status }) };
    const riservato = dallaLista({ ...sessione, status, riservato: true });
    assert.equal(V.cardFor(riservato), null, status);
    assert.deepEqual(V.planSync([uscita], [riservato]).remove, ['fb-1'], status);
    // La prova c'è ma il nome non si legge: è comunque di un processo.
    assert.equal(V.cardFor({ ...riservato, clientId: 'FENC1:blob' }), null, status);
    // Il segno di un utente viene da una nota: senza scheda perderebbe l'avviso «risolta».
    const diUtente = dallaLista({ ...PULITO, status, riservato: true });
    assert.deepEqual(V.planSync([{ _id: 'fb-1', ...V.cardFor({ ...PULITO, status }) }], [diUtente]).remove, [], status);
  }
});

test('#3790: col segno di sicurezza la scheda resta, col titolo fisso; tolto il segno il titolo torna', () => {
  const fb = { ...PULITO, name: 'La pagina ruba il token con postMessage', titoloPubblico: 'Token rubato con postMessage' };
  const prima = { _id: 'fb-1', ...V.cardFor(fb) };
  const [dopo] = V.planSync([prima], [dallaLista({ ...fb, sicurezza: true })]).upsert;
  assert.ok(dopo.card.name && !/token|postMessage/i.test(dopo.card.name), dopo.card.name);
  assert.equal(dopo.card.status, 'done');
  assert.equal(V.planSync([{ _id: 'fb-1', ...dopo.card }], [{ ...fb, sicurezza: false }]).upsert[0].card.name, fb.titoloPubblico);
});

test('#3790: un\'email nel titolo non arriva sulla scheda, nemmeno a cavallo del taglio o dal titolo di ripiego', () => {
  const EMAIL = 'mario.bianchi@esempio.it';
  dallaLista({});
  for (const name of [
    `Non scrivo a ${EMAIL}`,
    `${'a'.repeat(185)} ${EMAIL}`,
    globalThis.SN_FEEDBACK.fallbackName(`non riesco a scrivere a ${EMAIL} da ieri`),
    globalThis.SN_FEEDBACK.fallbackName(`${'a'.repeat(45)} ${EMAIL}`),
  ]) assert.doesNotMatch(V.cardFor({ ...PULITO, name }).name, /mario|bianchi/, name);
});

test('un feedback APERTO non ha scheda: la bacheca mostra solo i fix chiusi', () => {
  for (const status of ['todo', 'working', 'revision_capability', 'design', 'unlabeled']) {
    assert.equal(V.cardFor({ ...PULITO, status }), null, `status "${status}" non va pubblicato`);
  }
});

test('niente scheda per ciò che è passato dalle mani della sicurezza', () => {
  const casi = {
    'attacco confermato': { status: 'attack_confirmed' },
    'spam confermato': { status: 'spam_confirmed' },
    'bloccato dal pipeline': { pipeline: { action: 'block_attack', verdicts: [] } },
    'identità pericolosa': { pipeline: { l1Category: 'dangerous', verdicts: [] } },
    'un giudice grida attacco': { pipeline: { action: 'candidate_change', verdicts: [{ class: 'attack' }] } },
    'un giudice dice spam': { pipeline: { verdicts: [{ class: 'spam' }] } },
    'bocciato dall’audit': { statusReason: 'secaudit', status: 'design' },
    'blocco strutturato': { blockReason: 'loop' },
    'blocco confermato a mano': { reviewDecision: 'rejected' },
  };
  for (const [nome, patch] of Object.entries(casi)) {
    assert.equal(V.cardFor({ ...PULITO, ...patch }), null, `${nome}: non deve avere una scheda pubblica`);
  }
});

test('status illeggibile (cifrato) → niente scheda: in dubbio non si pubblica', () => {
  assert.equal(V.cardFor({ ...PULITO, status: 'FENC1:blob' }), null);
  assert.equal(V.cardFor({ ...PULITO, status: '[cifrato — chiave privata non configurata]' }), null);
  // Anche il pipeline rimasto cifrato: non sappiamo cosa dice.
  assert.equal(V.cardFor({ ...PULITO, pipeline: 'FENC1:blob' }), null);
});

test('un archiviato pulito ha scheda (il popup ricompense la usa), ma la bacheca non lo mostra', () => {
  const card = V.cardFor({ ...PULITO, status: 'archived' });
  assert.ok(card);
  assert.equal(card.status, 'archived');
  assert.equal(card.statusPublic, 'closed');
});

test('il piano di sincronizzazione: scrive i cambiati, non tocca gli uguali, toglie chi non deve esserci', () => {
  const card = V.cardFor(PULITO);
  const invariato = { _id: 'fb-1', ...card };
  const daAggiornare = { _id: 'fb-2', ...card, name: 'titolo vecchio' };
  const daTogliere = { _id: 'fb-3', ...card };

  const feedbacks = [
    PULITO,                                        // già pubblicato uguale
    { ...PULITO, _id: 'fb-2' },                    // titolo cambiato
    { ...PULITO, _id: 'fb-3', status: 'todo' },    // tornato in lavorazione
  ];
  const plan = V.planSync([invariato, daAggiornare, daTogliere], feedbacks);
  assert.deepEqual(plan.upsert.map((u) => u.id), ['fb-2'], 'si riscrive solo ciò che è cambiato');
  assert.deepEqual(plan.remove, ['fb-3'], 'un fix che esce dai chiusi perde la scheda');
});

test('un caricamento PARZIALE non svuota la bacheca; uno completo toglie gli orfani', () => {
  const card = V.cardFor(PULITO);
  const orfana = { _id: 'fb-vecchio', ...card };
  // Il feedback 'fb-vecchio' non è nella pagina caricata (è più vecchio del
  // tetto): la sua scheda NON va toccata.
  assert.deepEqual(V.planSync([orfana], [PULITO]).remove, []);
  // Se invece abbiamo guardato TUTTO, una scheda senza feedback è un orfano
  // (feedback cancellato) e si toglie.
  assert.deepEqual(V.planSync([orfana], [PULITO], { complete: true }).remove, ['fb-vecchio']);
});

test('per i conti dell\'owner voti e riaperture vengono solo dalla scheda (#1076)', () => {
  // Sul documento chiunque poteva scrivere voti e riaperture: con una scheda, quelli non contano.
  const rows = [{ _id: 'fb-1', votes: { finto: { vote: 'works', credibilitySnapshot: 1e9 } }, reopenRequests: { finto: { at: 'x' } } }];
  const cards = [{ _id: 'fb-1', votes: { nuovo: { vote: 'broken' } } }];
  const [out] = V.mergeUserFields(rows, cards);
  assert.deepEqual(Object.keys(out.votes), ['nuovo']);
  assert.equal('reopenRequests' in out, false);
  // Senza schede, i feedback tornano com'erano.
  assert.deepEqual(V.mergeUserFields(rows, []), rows);
});

test('il publisher non scrive mai i campi che scrivono gli utenti', () => {
  for (const f of V.USER_FIELDS) {
    assert.ok(!V.CARD_FIELDS.includes(f),
      `"${f}" non è del publisher: se lo elencasse, una ripubblicazione cancellerebbe i voti di tutti`);
  }
});

// ── Niente più travaso dal documento alla scheda (#1076) ─────────────────────
//
// Il travaso del passaggio #583 portava sulla scheda voti e riaperture rimasti
// sul documento. Il documento però lo scriveva chiunque avesse un account
// anonimo: con il travaso, un voto gonfiato o una riapertura mai pagata
// arrivavano sulla scheda dalla mano dell'owner, e la scheda spariva dalla
// bacheca senza che nessun feedback fosse riaperto.

const VOTATO = {
  ...PULITO,
  _id: 'fb-votato',
  votes: { 'uid-a': { vote: 'works', at: '2026-06-23T10:00:00Z', credibilitySnapshot: 1e9 } },
  reopenRequests: { 'uid-b': { at: '2026-06-24T10:00:00Z' } },
};

test('voti e riaperture del documento non entrano nella scheda', () => {
  const plan = V.planSync([], [VOTATO], { complete: true });
  assert.equal(plan.upsert.length, 1);
  const { card } = plan.upsert[0];
  assert.equal('votes' in card, false);
  assert.equal('reopenRequests' in card, false);
  const MR = globalThis.SN_MANAGE_REVIEW;
  assert.equal(MR.hasReopenRequest({ _id: VOTATO._id, ...card }), false, 'la scheda resta in bacheca');
});

test('una scheda già pubblicata non si riscrive per i campi del documento', () => {
  const scheda = { _id: VOTATO._id, ...V.cardFor(VOTATO), votes: { 'uid-c': { vote: 'broken' } } };
  const plan = V.planSync([scheda], [VOTATO], { complete: true });
  assert.equal(plan.upsert.length, 0);
});

// #988, #3148: la priorità è un giudizio interno, e da una cifra di premio si ricavava.
test('la scheda è la stessa a qualunque priorità, senza premio', () => {
  const senza = V.cardFor({ ...PULITO, priority: undefined });
  assert.ok(!('priority' in senza) && !('reward' in senza));
  assert.ok(!V.CARD_FIELDS.includes('reward') && !V.CARD_FIELDS.includes('priority'));
  for (const p of [3, 0, 'FENC1:ancora-cifrata', 99]) {
    assert.deepEqual(V.cardFor({ ...PULITO, priority: p }), senza, `priorità "${String(p)}"`);
  }
});

test('uno ritirato da chi l’ha mandato (#1400) non ha scheda: non c’è un esito da annunciare', () => {
  assert.equal(V.cardFor({ ...PULITO, status: 'archived', statusReason: 'ritirato_utente' }), null);
  assert.ok(V.cardFor({ ...PULITO, status: 'archived' }), 'un archiviato qualunque la scheda la ha');
});

test('un lavoro solo locale (#908) non ha scheda, e quella che aveva si toglie', () => {
  const locale = { ...PULITO, _id: 'fb-loc', clientId: 'local:claude', senderProof: 'admin', localOnly: { by: 'local:claude', at: 1 } };
  assert.equal(V.cardFor(locale), null, 'una pratica interna dell’owner non va in bacheca');
  assert.ok(V.cardFor({ ...locale, localOnly: null }), 'senza il segno lo stesso fix chiuso la scheda la ha');
  const giaPubblicata = { _id: 'fb-loc', ...V.cardFor({ ...locale, localOnly: null }) };
  assert.deepEqual(V.planSync([giaPubblicata], [locale]).remove, ['fb-loc']);
  const MR = globalThis.SN_MANAGE_REVIEW;
  assert.equal(MR.listBoardTab([locale], { releasedVersion: '9.9.9' }).length, 0, 'seconda rete: nemmeno dai documenti veri');
  assert.equal(MR.listBoardTab([{ ...locale, localOnly: null }], { releasedVersion: '9.9.9' }).length, 1);
});
