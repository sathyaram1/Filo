// #2270: in Gestione gli originali assorbiti in un pacchetto escono da liste e conteggi, e il pacchetto li elenca.
// Una regola sola (SN_FB_ATTESE.assorbito, #3367) per schede, conteggi, Archiviati e scheda pubblica; la transizione della fusione.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const m of ['feedbackTransitions.js', 'feedbackStatus.js', 'domande.js', 'feedbackAttese.js', 'manageReview.js']) require(join(ROOT, 'src', 'shared', m));
const MR = globalThis.SN_MANAGE_REVIEW;
const FS = globalThis.SN_FB_STATUS;
const ATT = globalThis.SN_FB_ATTESE;

const fb = (id, status, extra = {}) => ({ _id: id, seq: Number(id.replace(/\D/g, '')) || 1, subSeq: 0, name: `T ${id}`, status, createdAt: '2026-11-10T10:00:00Z', ...extra });
const DATI = [
  fb('p3', 'todo', { unisce: [{ id: 'a1', num: '#1' }, { id: 'a2', num: '2' }, { id: 'via', num: '#9' }] }),
  fb('a1', 'archived', { unitoIn: 'p3' }),
  fb('a2', 'archived', { unitoIn: 'p3' }),
  fb('z4', 'archived'),
  fb('c5', 'done', { unitoIn: 'p6', resolvedInVersion: '0.0.1' }),
  fb('q7', 'todo', { unitoIn: 'p3' }),
  fb('p6', 'done', { unisce: [{ id: 'c5', num: '#5' }], resolvedInVersion: '0.0.1' }),
];

test('un assorbito si segna fidato, o no, finché il suo pacchetto è aperto, anche annidato (#2267.2)', () => {
  const dati = [
    fb('p1', 'todo', { statusPublic: 'open', unisce: [{ id: 'p2', num: '#2' }] }),
    fb('p2', 'archived', { statusPublic: 'closed', unitoIn: 'p1', unisce: [{ id: 'a3', num: '#3' }] }),
    fb('a3', 'archived', { statusPublic: 'closed', unitoIn: 'p2' }),
  ];
  assert.equal(MR.fiduciaCheck(dati[2], dati).ok, true);
  assert.equal(MR.fiduciaTogliCheck({ ...dati[2], fiducia: 'fidato' }, dati).ok, true);
  const chiuso = [{ ...dati[0], status: 'done', statusPublic: 'closed', resolvedInVersion: '0.0.1' }, dati[1], dati[2]];
  assert.equal(MR.fiduciaCheck(dati[2], chiuso).ok, false, 'pacchetto fuso: nessun lavoro verrà');
  // Due che si dicono uno dentro l'altro non fanno un giro senza fine.
  const giro = [fb('g1', 'archived', { statusPublic: 'closed', unitoIn: 'g2', unisce: [{ id: 'g2', num: '#2' }] }), fb('g2', 'archived', { statusPublic: 'closed', unitoIn: 'g1', unisce: [{ id: 'g1', num: '#1' }] })];
  assert.equal(MR.fiduciaCheck(giro[0], giro).ok, false);
});

test('un assorbito (archiviato o chiuso col rimando) non sta in nessuna lista né conteggio; rimesso in coda dall’owner sì', () => {
  assert.equal(MR.assorbito(DATI[1], DATI), true);
  assert.equal(MR.assorbito(DATI[4], DATI), true);
  assert.equal(MR.assorbito(DATI[3], DATI), false);
  assert.equal(MR.assorbito(DATI[5], DATI), false, 'ripristinato in coda: si vede, o sparirebbe per sempre');
  const conti = MR.manageTabCounts(DATI, { releasedVersion: '9.9.9' });
  assert.equal(conti.archived, 1);
  assert.equal(conti.resolved, 1, 'il pacchetto fuso sì, il suo originale chiuso no');
  assert.equal(conti.queue, 2);
  assert.deepEqual(MR.listArchiveTab(DATI).map((f) => f._id), ['z4']);
  assert.deepEqual(MR.listForManageTab(DATI, 'queue').map((f) => f._id).sort(), ['p3', 'q7']);
  assert.equal(MR.manageTabFor(DATI[1]), 'archived', 'le azioni dell’owner restano quelle di un archiviato');
});

// #3367: il rimando da solo non basta. Conta il pacchetto: deve elencare l'originale e non essersi chiuso senza fondere.
const PRIMA = [
  // Pacchetto archiviato senza fusione (doppione, giudizio dell'owner): i suoi originali tornano archiviati qualunque.
  fb('p10', 'archived', { unisce: [{ id: 'o11', num: '#11' }] }),
  fb('o11', 'archived', { unitoIn: 'p10' }),
  // Genitore di un'unione del riordino: il figlio non è un pacchetto, non lo elenca.
  fb('f20', 'todo'),
  fb('g21', 'archived', { unitoIn: 'f20' }),
  // Rimando a un pacchetto che non c'è più.
  fb('g31', 'archived', { unitoIn: 'sparito' }),
  // Pacchetto aperto che non elenca questo originale.
  fb('p40', 'todo', { unisce: [{ id: 'altro', num: '#99' }] }),
  fb('o41', 'archived', { unitoIn: 'p40' }),
  // Pacchetto della sessione fuso prima del lavoro: l'originale archiviato aspetta la chiusura del server, e intanto resta dentro.
  fb('p50', 'done', { unisce: [{ id: 'o51', num: '#51' }], resolvedInVersion: '0.0.1' }),
  fb('o51', 'archived', { unitoIn: 'p50' }),
];

test('un originale il cui pacchetto non lo tiene più (archiviato, non pacchetto, sparito, non elencato) si vede negli Archiviati', () => {
  for (const id of ['o11', 'g21', 'g31', 'o41']) {
    assert.equal(MR.assorbito(PRIMA.find((f) => f._id === id), PRIMA), false, id);
  }
  assert.equal(MR.assorbito(PRIMA.find((f) => f._id === 'o51'), PRIMA), true, 'fuso: lo chiude il server con la frase del pacchetto');
  const archiviati = MR.listArchiveTab(PRIMA).map((f) => f._id).sort();
  assert.deepEqual(archiviati, ['g21', 'g31', 'o11', 'o41', 'p10']);
  assert.equal(MR.manageTabCounts(PRIMA, {}).archived, 5);
  // Lo stesso con lo stato riaperto: il pacchetto tornato in coda riprende i suoi originali.
  const riaperto = PRIMA.map((f) => (f._id === 'p10' ? { ...f, status: 'todo' } : f));
  assert.equal(MR.assorbito(riaperto.find((f) => f._id === 'o11'), riaperto), true);
  // La regola pura, anche per il server: senza il documento del pacchetto non è assorbito.
  assert.equal(ATT.assorbito({ _id: 'o11', status: 'archived', unitoIn: 'p10' }, null), false);
  assert.equal(ATT.assorbito({ _id: 'o11', status: 'archived', unitoIn: 'p10' }, { _id: 'p10', status: 'spam_confirmed', unisce: [{ id: 'o11', num: '#11' }] }), false);
  assert.equal(ATT.assorbito({ _id: 'o11', status: 'archived', unitoIn: 'p10' }, { _id: 'p10', status: 'working', unisce: [{ id: 'o11', num: '#11' }] }), true);
});

test('un pacchetto fuso e poi verificato dall’owner (archiviato con la versione) tiene i suoi originali', () => {
  const dati = [
    fb('p60', 'archived', { unisce: [{ id: 'o61', num: '#61' }, { id: 'o62', num: '#62' }], resolvedInVersion: '0.0.1' }),
    fb('o61', 'done', { unitoIn: 'p60', resolvedInVersion: '0.0.1', statusReason: 'pacchetto' }),
    fb('o62', 'archived', { unitoIn: 'p60' }),
  ];
  assert.equal(MR.assorbito(dati[1], dati), true, 'risolto con la fusione: non torna fra i Risolti da verificare');
  assert.equal(MR.assorbito(dati[2], dati), true, 'rimasto archiviato: lo chiude come risolto il server');
  assert.equal(MR.manageTabCounts(dati, { releasedVersion: '9.9.9' }).resolved, 0);
  assert.deepEqual(MR.listArchiveTab(dati).map((f) => f._id), ['p60']);
  assert.equal(ATT.assorbito({ _id: 'o62', status: 'archived', unitoIn: 'p60' }, { _id: 'p60', status: 'archived', resolvedInVersion: ' ', unisce: [{ id: 'o62', num: '#62' }] }), false, 'senza versione è chiuso senza fusione');
});

test('il pacchetto elenca i suoi originali nell’ordine, col titolo di quelli letti', () => {
  assert.deepEqual(MR.assorbitiDi(DATI[0], DATI), [
    { id: 'a1', num: '#1', titolo: 'T a1', presente: true },
    { id: 'a2', num: '#2', titolo: 'T a2', presente: true },
    { id: 'via', num: '#9', titolo: '', presente: false },
  ]);
  assert.deepEqual(MR.assorbitiDi(DATI[3], DATI), []);
});

test('chi ha mandato un assorbito non riceve «chiusa» all’assorbimento: la scheda pubblica nasce con la fusione, risolta', () => {
  for (const m of ['constants.js', 'feedbackClientIdHash.js', 'feedbackPublicView.js']) require(join(ROOT, 'src', 'shared', m));
  const V = globalThis.SN_FEEDBACK_PUBLIC_VIEW;
  const base = { _id: 'a9', seq: 9, subSeq: 0, name: 'Il menu', createdAt: '2026-11-10T10:00:00Z', clientIdHash: 'h', priority: 1 };
  const P = { _id: 'p3', seq: 3, subSeq: 0, status: 'todo', unisce: [{ id: 'a9', num: '#9' }] };
  assert.equal(V.cardFor({ ...base, status: 'archived', unitoIn: 'p3' }, [P]), null);
  const risolta = V.cardFor({ ...base, status: 'done', unitoIn: 'p3', userNote: 'Adesso il menu si apre.', resolvedInVersion: '0.2.300' }, [P]);
  assert.equal(risolta.status, 'done');
  assert.equal(risolta.userNote, 'Adesso il menu si apre.');
  assert.notEqual(V.cardFor({ ...base, status: 'archived' }), null, 'un archiviato qualunque ha la sua scheda come prima');
  assert.deepEqual(V.planSync([], [P, { ...base, status: 'archived', unitoIn: 'p3' }], { complete: true }).upsert, []);
});

test('#3367: la scheda «chiusa» resta a chi ha mandato un originale che nessun pacchetto aperto tiene', () => {
  const V = globalThis.SN_FEEDBACK_PUBLIC_VIEW;
  const base = { seq: 11, subSeq: 0, name: 'Il menu', createdAt: '2026-11-10T10:00:00Z', clientIdHash: 'h', priority: 1 };
  const elenco = PRIMA.map((f) => ({ ...base, ...f }));
  const piano = V.planSync([{ _id: 'o11' }, { _id: 'g21' }], elenco, { complete: true });
  const scritte = piano.upsert.map((u) => u.id).sort();
  for (const id of ['o11', 'g21', 'g31', 'o41']) assert.ok(scritte.includes(id), `${id} ha la sua scheda «chiusa»`);
  assert.ok(!scritte.includes('o51'), 'sotto un pacchetto fuso aspetta la chiusura come risolta');
  assert.deepEqual(piano.remove, [], 'nessuna scheda tolta a chi la aveva');
});

test('archived→done è del solo server, alla fusione del pacchetto', () => {
  assert.equal(FS.canTransition('archived', 'done', 'pipeline'), true);
  assert.equal(FS.canTransition('archived', 'done', 'owner'), false);
  assert.equal(FS.canTransition('archived', 'done', 'routine'), false);
});
