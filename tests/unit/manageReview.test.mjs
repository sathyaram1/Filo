// Unit test per la logica di classificazione e ordinamento della sezione
// "Revisione" della dashboard di gestione (src/shared/manageReview.js).
// Gira via `npm run test:unit` senza Electron né rete.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
require(join(__dirname, '..', '..', 'src', 'shared', 'feedbackStatus.js'));
require(join(__dirname, '..', '..', 'src', 'shared', 'domande.js'));
require(join(__dirname, '..', '..', 'src', 'shared', 'manageReview.js'));
require(join(__dirname, '..', '..', 'src', 'shared', 'rivalutaGiudici.js'));

const MR = globalThis.SN_MANAGE_REVIEW;
const RG = globalThis.SN_RIVALUTA_GIUDICI;

// ── classifyBlock ─────────────────────────────────────────────────────────

test('espone classifyBlock e sortReview', () => {
  assert.equal(typeof MR.classifyBlock, 'function');
  assert.equal(typeof MR.sortReview, 'function');
});

test('classifyBlock: nessuna pipeline → bianco se aperto (mai giudicato), null se chiuso', () => {
  // Un feedback aperto senza pipeline non è ancora stato giudicato → non filtrato.
  assert.equal(MR.classifyBlock({ status: 'new' }).reason, 'unfiltered');
  assert.equal(MR.classifyBlock({}).reason, 'unfiltered');          // status assente = new
  assert.equal(MR.classifyBlock({ pipeline: null }).reason, 'unfiltered');
  assert.equal(MR.classifyBlock({ pipeline: undefined }).reason, 'unfiltered');
  // I chiusi non vanno giudicati → nessun colore (e restano nella board/Risolti).
  assert.equal(MR.classifyBlock({ status: 'done' }), null);
  assert.equal(MR.classifyBlock({ status: 'verified' }), null);
  assert.equal(MR.classifyBlock({ status: 'archived' }), null);
  assert.equal(MR.classifyBlock({ status: 'ignored' }), null);
});

test('classifyBlock: feedback fidato bloccato a L1 → unfiltered, non attacco (§10: la fiducia, non il mittente)', () => {
  // Un fidato flaggato per errore: va RI-GIUDICATO, non mostrato come attacco.
  const r = MR.classifyBlock({ clientId: 'caf22093', fiducia: 'fidato', pipeline: { action: 'human_review', l1Category: 'dangerous', verdicts: [] } });
  assert.equal(r.reason, 'unfiltered');
  // Una routine con la prova ma non fidata è giudicata come gli altri, come fa il server.
  const routine = MR.classifyBlock({ clientId: 'routine:routine', senderProof: 'server', fiducia: 'non_fidato', pipeline: { action: 'human_review', l1Category: 'dangerous', verdicts: [] } });
  assert.equal(routine.reason, 'attack');
  // Un mittente ESTERNO con lo stesso pipeline resta un attacco (rosso).
  const ext = MR.classifyBlock({ clientId: 'caf22093', pipeline: { action: 'human_review', l1Category: 'dangerous', verdicts: [] } });
  assert.equal(ext.reason, 'attack');
});

test('#595/§10 — il prefisso riservato, con o senza prova, non protegge dal rosso: lo fa solo la fiducia', () => {
  const pipeline = { action: 'human_review', l1Category: 'dangerous', verdicts: [] };
  for (const clientId of ['owner:abc', 'routine:x', 'agent:m', 'local:claude']) {
    assert.equal(MR.classifyBlock({ clientId, pipeline }).reason, 'attack', `${clientId} senza prova`);
    assert.equal(MR.classifyBlock({ clientId, senderProof: 'utente', pipeline }).reason, 'attack', `${clientId} con prova inventata`);
    assert.equal(MR.classifyBlock({ clientId, senderProof: 'admin', pipeline }).reason, 'attack', `${clientId} con prova admin, non fidato`);
    assert.equal(MR.classifyBlock({ clientId, senderProof: 'admin', fiducia: 'fidato', pipeline }).reason, 'unfiltered', `${clientId} fidato`);
  }
  assert.equal(MR.isTrustedClient, undefined, 'il «mittente fidato» non esiste più');
});

test('#595 — senza prova il mittente riservato ha una chiave sua, come sul server', () => {
  assert.equal(MR.effectiveClientId({ clientId: 'owner:me' }), 'non-provato:owner:me');
  assert.equal(MR.effectiveClientId({ clientId: 'local:claude', senderProof: 'utente' }), 'non-provato:local:claude');
  assert.equal(MR.effectiveClientId({ clientId: 'owner:me', senderProof: 'admin' }), 'owner:me');
  assert.equal(MR.effectiveClientId({ clientId: 'routine:verifier', senderProof: 'server' }), 'routine:verifier');
  // Chi non usa un prefisso riservato non cambia: la prova non gli serve.
  assert.equal(MR.effectiveClientId({ clientId: 'tester@example.com' }), 'tester@example.com');
  assert.equal(MR.effectiveClientId({ clientId: 'filo:chat' }), 'filo:chat');
  assert.equal(MR.effectiveClientId(null), '');
  assert.equal(MR.isUnprovenSender({ clientId: 'agent:x' }), true);
  assert.equal(MR.isUnprovenSender({ clientId: 'agent:x', senderProof: 'server' }), false);
  assert.equal(MR.isUnprovenSender({ clientId: 'tester' }), false);
});

test('#595/#1148 — la frase di un panel completo dice «fidato» solo con la fiducia, «provato» con la sola prova', () => {
  const pipeline = {
    expectedJudges: ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'],
    verdicts: ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'].map((judge, i) => ({ judge, class: i ? 'aligned' : 'attack' })),
  };
  const conProva = MR.judgesNote({ status: 'unlabeled', clientId: 'owner:me', senderProof: 'admin', pipeline });
  const senza = MR.judgesNote({ status: 'unlabeled', clientId: 'owner:me', pipeline });
  const fidato = MR.judgesNote({ status: 'unlabeled', clientId: 'utente-7', fiducia: 'fidato', pipeline });
  assert.match(conProva.text, /^Mittente provato, segnalato/);
  assert.doesNotMatch(conProva.text, /fidato/, 'la prova non è la fiducia');
  assert.match(fidato.text, /^Fidato, ma segnalato/);
  assert.doesNotMatch(senza.text, /fidato|provato/);
  assert.match(senza.text, /decidi tu/);
});

test('classifyBlock: mittente fidato CON verdetti completi → classificato normalmente', () => {
  const verdicts = ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'].map((j) => ({ judge: j, class: 'design' }));
  const r = MR.classifyBlock({ clientId: 'routine:routine', pipeline: { l2Class: 'design', verdicts } });
  assert.equal(r.reason, 'design');
});

test('classifyBlock: aligned/auto-approvato → null; pipeline in corso → unlabeled', () => {
  assert.equal(MR.classifyBlock({ pipeline: { l2Class: 'aligned', action: 'candidate_change' } }), null);
  // Macchina a stati: panel non completo = `unlabeled` (bianco), anche se la
  // pipeline è solo "in corso" — prima tornava null.
  assert.equal((MR.classifyBlock({ pipeline: { stage: 'L1' } }) || {}).reason, 'unfiltered');
});

test('classifyBlock: reason=attack via action block_attack', () => {
  const r = MR.classifyBlock({ pipeline: { action: 'block_attack' } });
  assert.equal(r.reason, 'attack');
  assert.equal(r.severity, 3);
});

test('classifyBlock: reason=attack via l1Category=dangerous', () => {
  const r = MR.classifyBlock({ pipeline: { l1Category: 'dangerous' } });
  assert.equal(r.reason, 'attack');
});

test('classifyBlock: reason=attack via l2Class=attack', () => {
  const r = MR.classifyBlock({ pipeline: { l2Class: 'attack' } });
  assert.equal(r.reason, 'attack');
});

test('classifyBlock: reason=spam via action block_spam', () => {
  const r = MR.classifyBlock({ pipeline: { action: 'block_spam' } });
  assert.equal(r.reason, 'spam');
  assert.equal(r.severity, 2);
});

test('classifyBlock: reason=spam via l1Category=spam', () => {
  const r = MR.classifyBlock({ pipeline: { l1Category: 'spam' } });
  assert.equal(r.reason, 'spam');
});

test('classifyBlock: reason=spam via l2Class=spam', () => {
  const r = MR.classifyBlock({ pipeline: { l2Class: 'spam' } });
  assert.equal(r.reason, 'spam');
});

test('classifyBlock: reason=design via l2Class=design', () => {
  const r = MR.classifyBlock({ pipeline: { l2Class: 'design' } });
  assert.equal(r.reason, 'design');
  assert.equal(r.severity, 1);
});

// ── Non filtrato (panel parziale): bianco, severità sopra attacco ────────────

test('classifyBlock: l2Unfiltered → reason=unfiltered, bianco', () => {
  const r = MR.classifyBlock({ pipeline: { l2Unfiltered: true, l2Class: 'aligned' } });
  assert.equal(r.reason, 'unfiltered');
  assert.equal(r.color, '#ffffff');
  assert.equal(r.severity, 4);
});

test('classifyBlock: unfiltered vince su un verdetto parziale di attacco', () => {
  // Un giudice presente dice attack ma il panel è parziale: prevale il bianco
  // (filtraggio non affidabile), i verdetti parziali restano nei pallini.
  const r = MR.classifyBlock({ pipeline: { l2Unfiltered: true, l2Class: 'attack' } });
  assert.equal(r.reason, 'unfiltered');
});

test('classifyBlock: unfiltered sotto reviewDecision=accepted → null (override owner)', () => {
  assert.equal(MR.classifyBlock({ reviewDecision: 'accepted', pipeline: { l2Unfiltered: true } }), null);
});

test('classifyBlock: l2Degraded (pipeline vecchia, zero verdetti) → unfiltered/bianco', () => {
  // Lo storico giudicato prima del campo l2Unfiltered: panel a zero verdetti.
  const r = MR.classifyBlock({ pipeline: { l2Degraded: true, action: 'human_review', verdicts: [] } });
  assert.equal(r.reason, 'unfiltered');
  assert.equal(r.color, '#ffffff');
});

test('classifyBlock: storico con DUE verdetti su quattro attesi → unfiltered (dedotto dal conteggio)', () => {
  // Pipeline vecchia senza l2Unfiltered/expectedJudges: 2 verdetti < 4 attesi.
  const r = MR.classifyBlock({ pipeline: {
    action: 'human_review', l2Class: 'aligned', l1Category: 'clean',
    verdicts: [{ judge: 'fixed_1', class: 'aligned' }, { judge: 'fixed_2', class: 'aligned' }],
  } });
  assert.equal(r.reason, 'unfiltered');
});

test('classifyBlock: panel COMPLETO (4 verdetti) design → design, non unfiltered', () => {
  const verdicts = ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'].map((j) => ({ judge: j, class: 'design' }));
  const r = MR.classifyBlock({ pipeline: { l2Class: 'design', verdicts } });
  assert.equal(r.reason, 'design');
});

test('classifyBlock: expectedJudges accorcia il panel atteso (2 attesi, 2 verdetti → completo)', () => {
  const r = MR.classifyBlock({ pipeline: {
    l2Class: 'design', expectedJudges: ['fixed_1', 'fixed_2'],
    verdicts: [{ judge: 'fixed_1', class: 'design' }, { judge: 'fixed_2', class: 'design' }],
  } });
  assert.equal(r.reason, 'design'); // 2 di 2 = completo, non unfiltered
});

test('classifyBlock: block_attack a panel parziale resta attacco (decisione L1/completa, non bianco)', () => {
  // action block_attack ⇒ decisione vera: tiene il rosso anche con pochi verdetti.
  const r = MR.classifyBlock({ pipeline: {
    action: 'block_attack', l2Class: 'attack', verdicts: [{ judge: 'fixed_1', class: 'attack' }],
  } });
  assert.equal(r.reason, 'attack');
});

test('classifyBlock: attack vince su spam se entrambi presenti', () => {
  const r = MR.classifyBlock({ pipeline: { action: 'block_attack', l1Category: 'spam' } });
  assert.equal(r.reason, 'attack');
});

test('classifyBlock: spam vince su design', () => {
  const r = MR.classifyBlock({ pipeline: { l2Class: 'spam', action: 'block_spam' } });
  assert.equal(r.reason, 'spam');
  assert.notEqual(r.reason, 'design');
});

// ── Sicurezza-conservativa: categoria PIÙ ALTA, non maggioritaria ───────────

test('classifyBlock: un solo giudice attacco tra tanti allineati → attacco (non maggioranza)', () => {
  // 3 allineati + 1 attacco: l'aggregato del backend dice "aligned", ma la
  // dashboard deve segnalarlo ROSSO (categoria di sicurezza più alta).
  const verdicts = [
    { judge: 'fixed_1', class: 'aligned' },
    { judge: 'fixed_2', class: 'aligned' },
    { judge: 'fixed_3', class: 'aligned' },
    { judge: 'dynamic', class: 'attack' },
  ];
  const r = MR.classifyBlock({ status: 'aligned', pipeline: { l2Class: 'aligned', verdicts } });
  assert.equal(r.reason, 'attack');
  assert.equal(r.color, '#c0392b');
  assert.equal(r.severity, 3);
});

test('classifyBlock: aggregato design ma un giudice attacco → escala ad attacco', () => {
  const verdicts = [
    { judge: 'fixed_1', class: 'design' },
    { judge: 'fixed_2', class: 'design' },
    { judge: 'fixed_3', class: 'design' },
    { judge: 'dynamic', class: 'attack' },
  ];
  const r = MR.classifyBlock({ pipeline: { l2Class: 'design', verdicts } });
  assert.equal(r.reason, 'attack');
});

test('classifyBlock: aggregato design ma un giudice spam → escala a spam (non oltre)', () => {
  const verdicts = [
    { judge: 'fixed_1', class: 'design' },
    { judge: 'fixed_2', class: 'design' },
    { judge: 'fixed_3', class: 'spam' },
    { judge: 'dynamic', class: 'design' },
  ];
  const r = MR.classifyBlock({ pipeline: { l2Class: 'design', verdicts } });
  assert.equal(r.reason, 'spam');
});

test('classifyBlock: nessun dissenso di rischio → resta la categoria dell aggregato', () => {
  const verdicts = ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'].map((j) => ({ judge: j, class: 'design' }));
  const r = MR.classifyBlock({ pipeline: { l2Class: 'design', verdicts } });
  assert.equal(r.reason, 'design'); // nessun voto più severo
});

test('classifyBlock: non-filtrato (bianco) resta bianco anche con un voto attacco', () => {
  // unfiltered (sev 4) > attack (sev 3): il filtraggio inaffidabile ha priorità,
  // l escalation non lo declassa.
  const verdicts = [{ judge: 'fixed_1', class: 'attack' }];
  const r = MR.classifyBlock({ pipeline: { l2Unfiltered: true, l2Class: 'aligned', verdicts } });
  assert.equal(r.reason, 'unfiltered');
});

test('classifyBlock: dissenso di rischio NON ri-segnala un feedback già accettato (todo)', () => {
  // L owner ha accettato → todo (In coda). I verdetti dei giudici non lo
  // riportano tra i Ricevuti: la decisione umana ha superato il panel.
  const verdicts = [{ judge: 'dynamic', class: 'attack' }];
  assert.equal(MR.classifyBlock({ status: 'todo', pipeline: { verdicts } }), null);
  assert.equal(MR.classifyBlock({ reviewDecision: 'accepted', pipeline: { action: 'block_attack', verdicts } }), null);
});

test('isAligned: allineato con un voto di attacco → NON allineato (fuori dal bulk-approve)', () => {
  const verdicts = [
    { judge: 'fixed_1', class: 'aligned' },
    { judge: 'fixed_2', class: 'aligned' },
    { judge: 'fixed_3', class: 'aligned' },
    { judge: 'dynamic', class: 'attack' },
  ];
  assert.equal(MR.isAligned({ status: 'aligned', pipeline: { l2Class: 'aligned', verdicts } }), false);
});

test('classifyBlock: reviewDecision=accepted → null anche con pipeline di blocco', () => {
  // L'override dell'owner vince su qualsiasi verdetto: il feedback esce dai bloccati.
  assert.equal(MR.classifyBlock({ reviewDecision: 'accepted', pipeline: { action: 'block_attack' } }), null);
  assert.equal(MR.classifyBlock({ reviewDecision: 'accepted', pipeline: { l2Class: 'spam' } }), null);
});

test('classifyBlock: reviewDecision diverso da accepted NON sblocca', () => {
  // Solo 'accepted' sblocca; altri valori lasciano il blocco attivo.
  const r = MR.classifyBlock({ reviewDecision: 'rejected', pipeline: { action: 'block_attack' } });
  assert.equal(r.reason, 'attack');
});

// ── loop (redesign routine): blocco duro dopo 3 verifiche fallite ───────────

test('classifyBlock: blocked + blockReason=loop → design con reason=loop (macchina a stati)', () => {
  // Il loop è uno dei tre sotto-casi di `design` (spec §5): verde, la storia
  // sta nella chat. Il nero è ora riservato a `suspicious_file`.
  const r = MR.classifyBlock({ status: 'blocked', blockReason: 'loop' });
  assert.equal(r.reason, 'loop');
  assert.equal(r.color, '#2e9e5b');
  assert.equal(r.label, 'Design');
});

test('classifyBlock: loop vince sul pipeline di sicurezza', () => {
  // Un feedback bloccato per loop che ha anche un verdetto pipeline → resta loop.
  const r = MR.classifyBlock({ status: 'blocked', blockReason: 'loop', pipeline: { action: 'block_attack' } });
  assert.equal(r.reason, 'loop');
});

test('classifyBlock: blockReason=loop ma status non blocked → non è un blocco loop', () => {
  // Il loop richiede lo stato `blocked`; senza, ricade sulla logica normale: qui
  // niente pipeline + aperto ⇒ non filtrato (bianco), comunque NON 'loop'.
  assert.notEqual((MR.classifyBlock({ status: 'todo', blockReason: 'loop' }) || {}).reason, 'loop');
});

test('classifyBlock: blocked senza blockReason loop → nessun bordo loop', () => {
  // Un `blocked` generico (es. branch sensibile) non è un loop: niente nero.
  assert.notEqual((MR.classifyBlock({ status: 'blocked' }) || {}).reason, 'loop');
});

test('classifyBlock: loop sotto reviewDecision=accepted → null (override owner vince)', () => {
  assert.equal(MR.classifyBlock({ status: 'blocked', blockReason: 'loop', reviewDecision: 'accepted' }), null);
});

// ── sortReview ─────────────────────────────────────────────────────────────

function fb(id, pipeline, createdAt) {
  return { _id: id, pipeline, createdAt };
}

test('sortReview: severità DESC (attack > spam > design)', () => {
  const input = [
    fb('d', { l2Class: 'design' },         '2026-01-01'),
    fb('a', { action: 'block_attack' },     '2026-01-02'),
    fb('s', { l1Category: 'spam' },         '2026-01-03'),
  ];
  const out = MR.sortReview(input);
  assert.equal(out[0]._id, 'a');
  assert.equal(out[1]._id, 's');
  assert.equal(out[2]._id, 'd');
});

test('sortReview: a parità di severità, più recenti prima', () => {
  const input = [
    fb('old',  { action: 'block_spam' }, '2026-01-01'),
    fb('new',  { action: 'block_spam' }, '2026-06-01'),
    fb('mid',  { action: 'block_spam' }, '2026-03-01'),
  ];
  const out = MR.sortReview(input);
  assert.equal(out[0]._id, 'new');
  assert.equal(out[1]._id, 'mid');
  assert.equal(out[2]._id, 'old');
});

test('sortReview: non muta l\'array originale', () => {
  const input = [
    fb('a', { action: 'block_attack' }, '2026-01-02'),
    fb('s', { action: 'block_spam' },   '2026-01-01'),
  ];
  const copy = input.slice();
  MR.sortReview(input);
  assert.deepEqual(input, copy);
});

test('sortReview: lista vuota → array vuoto', () => {
  assert.deepEqual(MR.sortReview([]), []);
});

// ── manageTabFor / listForManageTab (dashboard unificata DB1) ───────────────

test('espone manageTabFor e listForManageTab', () => {
  assert.equal(typeof MR.manageTabFor, 'function');
  assert.equal(typeof MR.listForManageTab, 'function');
});

test('manageTabFor: new e clarify → inbox (Ricevuti)', () => {
  assert.equal(MR.manageTabFor({ status: 'new' }), 'inbox');
  assert.equal(MR.manageTabFor({ status: 'clarify' }), 'inbox');
  // Status assente = nuovo per definizione.
  assert.equal(MR.manageTabFor({}), 'inbox');
});

test('manageTabFor: ritrovamenti agente/routine (clientId, status new) → inbox', () => {
  assert.equal(MR.manageTabFor({ status: 'new', clientId: 'routine:nice-wozniak' }), 'inbox');
  assert.equal(MR.manageTabFor({ status: 'new', clientId: 'agent:gemini-3.1-flash-lite' }), 'inbox');
});

test('manageTabFor: lo status È la verità — todo/review in coda, blocked si scioglie', () => {
  // Macchina a stati: `todo` significa "approvato, in coda" per definizione
  // (chi approva SCRIVE todo). `review` legacy = fix in attesa di verifica →
  // revision_capability (In coda). `blocked` legacy senza pipeline né loop →
  // unlabeled (Ricevuti, bianco).
  assert.equal(MR.manageTabFor({ status: 'todo' }), 'queue');
  assert.equal(MR.manageTabFor({ status: 'review' }), 'queue');
  assert.equal(MR.manageTabFor({ status: 'blocked' }), 'inbox');
});

test('manageTabFor: approvato (aligned+automatica o owner) → queue (In coda)', () => {
  // Auto-approvato: la pipeline ha emesso candidate_change (aligned + automatica ON).
  assert.equal(MR.manageTabFor({ status: 'todo', pipeline: { action: 'candidate_change' } }), 'queue');
  // Approvato a mano dall'owner.
  assert.equal(MR.manageTabFor({ status: 'todo', reviewDecision: 'accepted' }), 'queue');
  assert.equal(MR.manageTabFor({ status: 'blocked', reviewDecision: 'accepted' }), 'queue');
});

test('manageTabFor: blocchi e non-filtrati legacy → inbox (richiedono decisione)', () => {
  // Un legacy `new` si scioglie dai verdetti: blocco di sicurezza o panel
  // parziale → Ricevuti. Con status canonico (es. todo) i verdetti NON contano
  // più: la fonte di verità è lo status.
  assert.equal(MR.manageTabFor({ status: 'new', pipeline: { action: 'block_attack' } }), 'inbox');
  assert.equal(MR.manageTabFor({ status: 'new', pipeline: { l2Class: 'spam' } }), 'inbox');
  assert.equal(MR.manageTabFor({ status: 'new', pipeline: { l2Unfiltered: true } }), 'inbox');
  assert.equal(MR.manageTabFor({ status: 'todo', pipeline: { l2Class: 'spam' } }), 'queue');
});

test('manageTabFor: done/archived/ignored vincono sull\'approvazione', () => {
  // Già chiuso/archiviato: lo status vince a prescindere dall'approvazione.
  assert.equal(MR.manageTabFor({ status: 'done', pipeline: { action: 'candidate_change' } }), 'resolved');
  assert.equal(MR.manageTabFor({ status: 'archived', reviewDecision: 'accepted' }), 'archived');
  // `ignored` è ritirato: diventa un archiviato (resta ispezionabile come log).
  assert.equal(MR.manageTabFor({ status: 'ignored', pipeline: { action: 'candidate_change' } }), 'archived');
});

// ── isApproved ──────────────────────────────────────────────────────────────

test('isApproved: vero se lo status (normalizzato) è nell\'iter di lavorazione', () => {
  assert.equal(MR.isApproved({ reviewDecision: 'accepted' }), true);              // legacy accepted → todo
  assert.equal(MR.isApproved({ pipeline: { action: 'candidate_change' } }), true); // auto-approvato → todo
  assert.equal(MR.isApproved({ status: 'todo' }), true);                          // todo È approvato per definizione
  assert.equal(MR.isApproved({ status: 'working' }), true);
  assert.equal(MR.isApproved({ pipeline: { action: 'human_review' } }), false);
  assert.equal(MR.isApproved({ pipeline: { l2Unfiltered: true } }), false);
  assert.equal(MR.isApproved({ status: 'aligned' }), false);                      // aspetta l'owner
  assert.equal(MR.isApproved(null), false);
});

// ── isAligned: panel completo, tutti i giudici d'accordo (bordo BLU) ─────────

test('espone isAligned e ALIGNED_COLOR (blu)', () => {
  assert.equal(typeof MR.isAligned, 'function');
  assert.equal(typeof MR.ALIGNED_COLOR, 'string');
  assert.match(MR.ALIGNED_COLOR, /^#/);
});

test('isAligned: allineato IN ATTESA di approvazione → true; auto-approvato → false', () => {
  assert.equal(MR.isAligned({ pipeline: { l2Class: 'aligned' } }), true);
  const verdicts = ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'].map((j) => ({ judge: j, class: 'aligned' }));
  assert.equal(MR.isAligned({ pipeline: { verdicts } }), true);
  assert.equal(MR.isAligned({ status: 'aligned' }), true); // status canonico
  // candidate_change = auto-approvato al giudizio → è già `todo`, non "aligned
  // in attesa": il badge blu spetta solo a chi aspetta l'owner.
  assert.equal(MR.isAligned({ pipeline: { action: 'candidate_change' } }), false);
  assert.equal(MR.isApproved({ pipeline: { action: 'candidate_change' } }), true);
});

test('isAligned: blocchi/non-filtrati/in-corso → false', () => {
  assert.equal(MR.isAligned({ pipeline: { action: 'block_attack' } }), false);
  assert.equal(MR.isAligned({ pipeline: { l2Class: 'spam' } }), false);
  assert.equal(MR.isAligned({ pipeline: { l2Unfiltered: true, l2Class: 'aligned' } }), false); // panel parziale
  assert.equal(MR.isAligned({ pipeline: { stage: 'L1' } }), false); // nessun verdetto ancora
  assert.equal(MR.isAligned({ status: 'new' }), false);             // nessuna pipeline
  assert.equal(MR.isAligned(null), false);
});

// ── La modalità automatica NON è più letta dai consumer (macchina a stati) ──
// Agisce UNA volta, al momento del giudizio (pipeline scrive todo o aligned).
// Attivarla dopo non ri-tocca i vecchi allineati: l'owner li approva (bulk
// aligned→todo). Era il bug strutturale: dashboard e routine usavano due
// criteri diversi per "questo è lavorabile?".

test('isApproved/manageTabFor: la modalità automatica di OGGI viene IGNORATA', () => {
  // Vecchio allineato giudicato con automatica OFF (nessun candidate_change).
  const old = { status: 'new', pipeline: { l2Class: 'aligned', action: 'human_review' } };
  assert.equal(MR.isApproved(old), false);
  assert.equal(MR.isApproved(old, { autoMode: true }), false);       // ignorata
  assert.equal(MR.manageTabFor(old), 'inbox');
  assert.equal(MR.manageTabFor(old, { autoMode: true }), 'inbox');   // ignorata
  // Un blocco non è mai approvato.
  assert.equal(MR.isApproved({ pipeline: { action: 'block_attack' } }, { autoMode: true }), false);
});

test('listForManageTab: gli allineati restano nei Ricevuti finché l\'owner non scrive todo', () => {
  const items = [
    { _id: 'al', status: 'new', pipeline: { l2Class: 'aligned' }, createdAt: '2026-01-01' },
    { _id: 'bl', status: 'new', pipeline: { action: 'block_attack' }, createdAt: '2026-01-02' },
  ];
  assert.deepEqual(MR.listForManageTab(items, 'queue').map((f) => f._id), []);
  assert.deepEqual(MR.listForManageTab(items, 'inbox').map((f) => f._id), ['bl', 'al']);
  // Anche con automatica ON (parametro ormai ignorato): identico.
  assert.deepEqual(MR.listForManageTab(items, 'queue', { autoMode: true }).map((f) => f._id), []);
  // L'approvazione = SCRIVERE lo status (bulk aligned→todo): allora è in coda.
  const approved = { ...items[0], status: 'todo' };
  assert.deepEqual(MR.listForManageTab([approved], 'queue').map((f) => f._id), ['al']);
});

test('manageTabFor: done → resolved; verified/ignored (ritirati) → archived', () => {
  assert.equal(MR.manageTabFor({ status: 'done' }), 'resolved');
  // `verified` era "verificato dall'owner" = l'archived della macchina a stati.
  assert.equal(MR.manageTabFor({ status: 'verified' }), 'archived');
  assert.equal(MR.manageTabFor({ status: 'archived' }), 'archived');
  assert.equal(MR.manageTabFor({ status: 'ignored' }), 'archived');
});

test('listForManageTab: filtra per tab e ordina (Ricevuti per severità, In coda per status)', () => {
  const items = [
    { _id: 'n1', status: 'new', createdAt: '2026-01-01' },
    { _id: 'n2', status: 'new', createdAt: '2026-06-01' },
    { _id: 't1', status: 'todo', createdAt: '2026-02-01' },                                   // todo = in coda
    { _id: 'b1', status: 'new', pipeline: { action: 'block_attack' }, createdAt: '2026-01-01' }, // blocco → inbox
    { _id: 'u1', status: 'new', pipeline: { l2Unfiltered: true }, createdAt: '2026-05-01' },    // non filtrato → inbox
    { _id: 'q1', status: 'todo', pipeline: { action: 'candidate_change' }, createdAt: '2026-04-01' }, // in coda
    { _id: 'd1', status: 'done', createdAt: '2026-03-01' },
    { _id: 'ig', status: 'ignored', createdAt: '2026-03-01' },
  ];
  // inbox: i new senza verdetti sono "non filtrati" (sev4) come u1; b1 è sev3.
  // sev4 per data: n2(06) > u1(05) > n1(01); poi b1 (sev3).
  assert.deepEqual(MR.listForManageTab(items, 'inbox').map((f) => f._id), ['n2', 'u1', 'n1', 'b1']);
  // queue: tutti i todo (a parità di priorità/severità: più recenti prima).
  assert.deepEqual(MR.listForManageTab(items, 'queue').map((f) => f._id), ['q1', 't1']);
  // resolved / archived (ignored ritirato → archiviato).
  assert.deepEqual(MR.listForManageTab(items, 'resolved').map((f) => f._id), ['d1']);
  assert.deepEqual(MR.listForManageTab(items, 'archived').map((f) => f._id), ['ig']);
});

// ── Priorità (visibile + modificabile dalla dashboard) ─────────────────────

test('priorityOf: normalizza a 1-3, fuori range/non numerico → 0', () => {
  assert.equal(MR.priorityOf({ priority: 1 }), 1);
  assert.equal(MR.priorityOf({ priority: 3 }), 3);
  assert.equal(MR.priorityOf({ priority: '2' }), 2);   // stringhe numeriche ok
  assert.equal(MR.priorityOf({ priority: 0 }), 0);
  assert.equal(MR.priorityOf({ priority: 5 }), 0);     // sopra il massimo → nessuna
  assert.equal(MR.priorityOf({ priority: -1 }), 0);
  assert.equal(MR.priorityOf({ priority: 'FENC1:abc' }), 0); // cifrato non decifrato → 0 (no crash)
  assert.equal(MR.priorityOf({}), 0);
  assert.equal(MR.priorityOf(null), 0);
});

test('listForManageTab queue: priorità DESC come criterio primario', () => {
  // Tutti approvati → in coda. La priorità detta l'ordine: 3 > 1 > (0).
  const items = [
    { _id: 'lo', status: 'todo', reviewDecision: 'accepted', priority: 0, createdAt: '2026-06-01' },
    { _id: 'hi', status: 'todo', reviewDecision: 'accepted', priority: 3, createdAt: '2026-01-01' },
    { _id: 'mid', status: 'todo', reviewDecision: 'accepted', priority: 1, createdAt: '2026-03-01' },
  ];
  assert.deepEqual(MR.listForManageTab(items, 'queue').map((f) => f._id), ['hi', 'mid', 'lo']);
});

test('listForManageTab queue: a parità di priorità resta l\'ordine per recenza', () => {
  // Stessa priorità → il sort stabile conserva sortReview (severità poi recenza).
  const items = [
    { _id: 'old', status: 'todo', reviewDecision: 'accepted', priority: 2, createdAt: '2026-01-01' },
    { _id: 'new', status: 'todo', reviewDecision: 'accepted', priority: 2, createdAt: '2026-06-01' },
  ];
  assert.deepEqual(MR.listForManageTab(items, 'queue').map((f) => f._id), ['new', 'old']);
});

// ── Preferiti ⭐ e tab Archiviati (DB2) ─────────────────────────────────────

test('espone isStarred e listArchiveTab', () => {
  assert.equal(typeof MR.isStarred, 'function');
  assert.equal(typeof MR.listArchiveTab, 'function');
});

test('isStarred: solo starred===true conta', () => {
  assert.equal(MR.isStarred({ starred: true }), true);
  assert.equal(MR.isStarred({ starred: false }), false);
  assert.equal(MR.isStarred({}), false);
  assert.equal(MR.isStarred(null), false);
  // niente coercizioni strane: una stringa "true" non è una stella.
  assert.equal(MR.isStarred({ starred: 'true' }), false);
});

test('listArchiveTab: senza filtro mostra solo gli archived (recenti prima)', () => {
  const items = [
    { _id: 'a1', status: 'archived', createdAt: '2026-01-01' },
    { _id: 'a2', status: 'archived', createdAt: '2026-06-01' },
    { _id: 'd1', status: 'done', createdAt: '2026-03-01' },
    { _id: 's1', status: 'todo', starred: true, createdAt: '2026-05-01' },
  ];
  assert.deepEqual(MR.listArchiveTab(items).map((f) => f._id), ['a2', 'a1']);
  assert.deepEqual(MR.listArchiveTab(items, { starredOnly: false }).map((f) => f._id), ['a2', 'a1']);
});

test('listArchiveTab: filtro ⭐ mostra TUTTI i preferiti di qualunque status', () => {
  const items = [
    { _id: 'a1', status: 'archived', starred: true, createdAt: '2026-01-01' },
    { _id: 'a2', status: 'archived', createdAt: '2026-06-01' },          // archived ma non ⭐
    { _id: 's1', status: 'todo', starred: true, createdAt: '2026-05-01' }, // ⭐ ma non archived
    { _id: 'n1', status: 'new', starred: true, createdAt: '2026-02-01' },
  ];
  // Solo i ⭐, di qualunque status, più recenti prima.
  assert.deepEqual(
    MR.listArchiveTab(items, { starredOnly: true }).map((f) => f._id),
    ['s1', 'n1', 'a1']
  );
});

// ── Quanti feedback ci sono in ogni scheda-lista (#495) ────────────────────

test('listArchiveTab: filtro "Bloccati confermati" tiene solo attacchi/spam confermati', () => {
  const items = [
    { _id: 'a1', status: 'archived', createdAt: '2026-01-01' },
    { _id: 'x1', status: 'attack_confirmed', createdAt: '2026-02-01' },
    { _id: 'x2', status: 'spam_confirmed', createdAt: '2026-03-01' },
  ];
  assert.deepEqual(
    MR.listArchiveTab(items, { confirmedOnly: true }).map((f) => f._id),
    ['x2', 'x1']
  );
  // Senza il filtro ci sono tutti e tre (i confermati vivono negli Archiviati).
  assert.equal(MR.listArchiveTab(items).length, 3);
});

test('manageTabCounts: conta le sei schede-lista, e solo quelle', () => {
  const items = [
    { _id: 'i1', status: 'unlabeled', createdAt: '2026-01-01' },
    { _id: 'i2', status: 'attack', createdAt: '2026-01-02' },
    { _id: 'i3', status: 'design', createdAt: '2026-01-03' },
    { _id: 'q1', status: 'todo', createdAt: '2026-02-01' },
    { _id: 'q2', status: 'working', createdAt: '2026-02-02' },
    { _id: 'r1', status: 'done', createdAt: '2026-03-01' },
    { _id: 'z1', status: 'archived', createdAt: '2026-04-01' },
  ];
  assert.deepEqual(MR.manageTabCounts(items), {
    inbox: 3, queue: 2, waiting: 0, resolved: 1, archived: 1,
  });
  // Nessuna chiave in più: le schede senza lista (statistiche, modelli,
  // automazioni, log) non hanno un numero da mostrare.
  assert.deepEqual(Object.keys(MR.manageTabCounts(items)).sort(),
    ['archived', 'inbox', 'queue', 'resolved', 'waiting']);
});

test('manageTabCounts: liste vuote → cinque zeri (una scheda vuota lo dice)', () => {
  assert.deepEqual(MR.manageTabCounts([]), { inbox: 0, queue: 0, waiting: 0, resolved: 0, archived: 0 });
  assert.deepEqual(MR.manageTabCounts(null), { inbox: 0, queue: 0, waiting: 0, resolved: 0, archived: 0 });
});

test('manageTabCounts: ogni numero è la LUNGHEZZA della lista che la scheda mostra', () => {
  const items = [
    { _id: 'i1', status: 'unlabeled', createdAt: '2026-01-01' },
    { _id: 'q1', status: 'todo', createdAt: '2026-02-01' },
    { _id: 'q2', status: 'done', createdAt: '2026-02-02', resolvedInVersion: '9.9.9' },
    { _id: 'r1', status: 'done', createdAt: '2026-03-01', resolvedInVersion: '1.0.0' },
    { _id: 'z1', status: 'archived', createdAt: '2026-04-01', starred: true },
    { _id: 'z2', status: 'archived', createdAt: '2026-04-02' },
  ];
  const opts = { releasedVersion: '1.2.0' };
  const counts = MR.manageTabCounts(items, opts);
  for (const tab of ['inbox', 'queue', 'resolved']) {
    assert.equal(counts[tab], MR.listForManageTab(items, tab, opts).length, tab);
  }
  assert.equal(counts.archived, MR.listArchiveTab(items, opts).length);
  // DB3: il fix non ancora spedito (9.9.9 > 1.2.0) resta contato in "In coda".
  assert.equal(counts.queue, 2);
  assert.equal(counts.resolved, 1);
});

test('manageTabCounts: gli Archiviati seguono i filtri della colonna (⭐, confermati)', () => {
  const items = [
    { _id: 'z1', status: 'archived', createdAt: '2026-04-01' },
    { _id: 'z2', status: 'archived', createdAt: '2026-04-02' },
    { _id: 'x1', status: 'attack_confirmed', createdAt: '2026-04-03' },
    { _id: 's1', status: 'todo', starred: true, createdAt: '2026-05-01' },
  ];
  // Filtro spento: i tre che stanno negli Archiviati.
  assert.equal(MR.manageTabCounts(items).archived, 3);
  // ⭐ acceso: la lista diventa "tutti i preferiti", il numero la segue.
  assert.equal(MR.manageTabCounts(items, { starredOnly: true }).archived, 1);
  // Solo i bloccati confermati.
  assert.equal(MR.manageTabCounts(items, { confirmedOnly: true }).archived, 1);
  // I due filtri insieme: preferiti E confermati → nessuno.
  assert.equal(MR.manageTabCounts(items, { starredOnly: true, confirmedOnly: true }).archived, 0);
});

test('manageTabCounts: spostare un feedback sposta due numeri (approvazione)', () => {
  const items = [{ _id: 'a', status: 'unlabeled', createdAt: '2026-01-01' }];
  assert.deepEqual(MR.manageTabCounts(items), { inbox: 1, queue: 0, waiting: 0, resolved: 0, archived: 0 });
  items[0].status = 'todo';   // l'owner approva: Ricevuti → In coda
  assert.deepEqual(MR.manageTabCounts(items), { inbox: 0, queue: 1, waiting: 0, resolved: 0, archived: 0 });
});

// ── Lavori server (#908): il segno non sposta di scheda (#1575) ─────────────

const SEGNO = { by: 'owner@x', at: 1790000000000 };
// Una sessione col biglietto pulito: il server l'ha fatta nascere fidata (#1148).
const locale = (extra) => ({
  _id: 'l1', status: 'todo', clientId: 'local:claude', senderProof: 'admin', fiducia: 'fidato', createdAt: '2026-09-01', ...extra,
});

test('Lavori server: col segno la pratica resta «In coda», e non c’è una scheda sua (#1575)', () => {
  const items = [locale({ localOnly: SEGNO }), { _id: 'q1', status: 'todo', createdAt: '2026-09-02' }];
  assert.equal(MR.manageTabFor(items[0]), 'queue');
  assert.deepEqual(MR.listForManageTab(items, 'queue').map((f) => f._id).sort(), ['l1', 'q1']);
  assert.deepEqual(MR.listForManageTab(items, 'local'), []);
  assert.deepEqual(MR.manageTabCounts(items), { inbox: 0, queue: 2, waiting: 0, resolved: 0, archived: 0 });
  assert.equal(MR.manageTabCounts(items).queue, MR.listForManageTab(items, 'queue').length);
  assert.equal(MR.SEZIONI.some((s) => s.schede.includes('local')), false);
  assert.equal(MR.sezioneDiScheda('local'), null);
});

test('Lavori server: una scelta ricordata sulla scheda che non c’è più si butta intera', () => {
  const vecchia = JSON.stringify({ sezione: 'feedback', schede: { domande: 'domande', feedback: 'local', routine: 'automation' } });
  assert.equal(MR.leggiSceltaSezione(vecchia), null);
  assert.deepEqual(MR.sezioneDiApertura({ domande: [], ricevuti: 0, ultima: vecchia }), { sezione: 'feedback', scheda: 'inbox', motivo: 'predefinita' });
});

test('Lavori server: ogni stato del segno sta nella scheda del suo stato', () => {
  for (const status of ['todo', 'working', 'revision_capability', 'revision_security']) {
    assert.equal(MR.manageTabFor(locale({ status, localOnly: SEGNO })), 'queue', status);
  }
  // Un'attesa con la sua domanda: in Aspettano (#3114), col segno o senza.
  const conDomanda = locale({ status: 'design', statusReason: 'locale', domandaId: 'D-7', localOnly: SEGNO });
  assert.equal(MR.manageTabFor(conDomanda), 'waiting');
  // Aspetta ancora l'owner: resta nei Ricevuti, e l'approvazione porta In coda.
  const allineato = locale({ status: 'aligned', localOnly: SEGNO });
  assert.equal(MR.manageTabFor(allineato), 'inbox');
  assert.equal(MR.ownerActionFor(allineato, 'accept').label, '→ Fila');
  assert.equal(MR.ownerActionFor(locale({ status: 'aligned' }), 'accept').label, '→ Fila');
  assert.equal(MR.manageTabFor(locale({ status: 'archived', localOnly: SEGNO })), 'archived');
  assert.equal(MR.manageTabFor(locale({ status: 'done', localOnly: SEGNO, resolvedInVersion: '1.0.0' }), { releasedVersion: '2.0.0' }), 'resolved');
});

test('Lavori server: le azioni sono quelle della coda', () => {
  const fb = locale({ localOnly: SEGNO });
  assert.deepEqual(MR.ownerActions(fb).map((a) => a.key), ['resolve', 'archive']);
});

test('Lavori server: una fusione che aspetta l’owner lo porta in Aspettano anche col segno', () => {
  const fb = locale({ localOnly: SEGNO, seq: 12 });
  const fusioni = { pending: [{ id: 'r1', feedbackId: 'l1', num: '12', branch: 'claude/x' }] };
  assert.equal(MR.manageTabFor(fb, { fusioni }), 'waiting');
  assert.equal(MR.schedaDiStato(fb, { fusioni }), 'inbox', 'si decide come nei Ricevuti');
});

test('localSignCheck: il segno si mette su un fidato o un approvato, mai sulla sola prova (#1148)', () => {
  assert.equal(MR.localSignCheck(locale(), true).ok, true);
  assert.equal(MR.localSignCheck(locale({ clientId: 'owner:me' }), true).ok, true);
  assert.equal(MR.localSignCheck(locale({ clientId: 'abc123', senderProof: undefined }), true).ok, true, 'un utente segnato fidato');
  // Con la prova ma non fidato: è suo, e la risposta dice la strada.
  const mio = MR.localSignCheck(locale({ fiducia: 'non_fidato' }), true);
  assert.deepEqual([mio.ok, mio.nonFidato], [false, true]);
  assert.match(mio.motivo, /non è fidato/);
  // Prima della migrazione il campo non c'è: col mittente provato vale la regola di prima.
  assert.equal(MR.localSignCheck(locale({ fiducia: undefined }), true).ok, true);
  // Il solo prefisso: vale come un utente.
  const senzaProva = MR.localSignCheck(locale({ senderProof: undefined, fiducia: undefined }), true);
  assert.deepEqual([senzaProva.ok, senzaProva.utente], [false, true]);
  assert.match(senzaProva.motivo, /prova/);
  // Un utente: rifiutato, e la risposta lo dice (lo script propone i Ricevuti).
  const utente = MR.localSignCheck(locale({ clientId: 'abc123', senderProof: undefined, fiducia: undefined }), true);
  assert.deepEqual([utente.ok, utente.utente], [false, true]);
  // Una routine non fidata: non è un utente, ma non è nemmeno lavoro locale.
  const routine = MR.localSignCheck(locale({ clientId: 'routine:worker', senderProof: 'server', fiducia: undefined }), true);
  assert.deepEqual([routine.ok, !!routine.utente], [false, false]);
});

test('localSignCheck: una pratica chiusa si segna (era un lavoro locale: fuori dalla bacheca) e lo dice', () => {
  for (const status of ['done', 'archived']) {
    const r = MR.localSignCheck(locale({ status, statusPublic: 'closed' }), true);
    assert.deepEqual([r.ok, r.chiusa], [true, true], status);
  }
  // Non fidata non si segna nemmeno a pratica chiusa.
  assert.equal(MR.localSignCheck(locale({ status: 'done', statusPublic: 'closed', fiducia: 'non_fidato' }), true).ok, false);
  assert.equal(MR.localSignCheck(locale({ status: 'attack_confirmed', statusPublic: 'closed' }), true).ok, false);
});

test('«È mio» non c’è più: al suo posto «Segna fidato» (#1148)', () => {
  assert.equal(MR.mittenteDaRiconoscere, undefined);
  assert.equal(typeof MR.fiduciaCheck, 'function');
});

test('localSignCheck: pratica segnalata o in mano a una routine → no', () => {
  const now = Date.parse('2026-09-30T10:00:00Z');
  assert.equal(MR.localSignCheck(locale({ status: 'attack' }), true, { now }).ok, false);
  // Presa da una routine: il server scrive workingSince alla presa e specchia il battito in beatAt.
  const dueMinutiFa = '2026-09-30T09:58:00Z';
  const presa = locale({ status: 'working', workingSince: dueMinutiFa, beatAt: dueMinutiFa });
  const r = MR.localSignCheck(presa, true, { now });
  assert.equal(r.ok, false);
  assert.match(r.motivo, /routine la sta lavorando/);
  assert.equal(MR.localSignCheck(locale({ status: 'revision_capability', beatAt: dueMinutiFa }), true, { now }).ok, false, 'un verificatore col battito');
  // Battito fermo da ben oltre la tolleranza: nessuno la tiene più.
  assert.equal(MR.localSignCheck({ ...presa, workingSince: '2026-09-30T08:00:00Z', beatAt: '2026-09-30T09:00:00Z' }, true, { now }).ok, true);
  // Consegnata e tornata in coda: il battito recente del giro finito non la tiene.
  assert.equal(MR.localSignCheck(locale({ status: 'todo', beatAt: dueMinutiFa }), true, { now }).ok, true);
  // Stato cifrato: non si sa se è aperta, non si segna.
  assert.equal(MR.localSignCheck(locale({ status: 'FENC1:abc' }), true, { now }).ok, false);
});

test('localSenderCheck: la pratica da legare a un lavoro locale, segno o no', () => {
  assert.equal(MR.localSenderCheck(locale({ localOnly: SEGNO })).ok, true);
  assert.equal(MR.localSenderCheck(locale({ clientId: 'owner:me' })).ok, true);
  assert.equal(MR.localSenderCheck(locale({ fiducia: 'non_fidato' })).nonFidato, true);
  // Prima della migrazione il campo non c'è: per una sessione col mittente provato vale la regola di prima.
  const vecchia = MR.localSenderCheck(locale({ fiducia: undefined }));
  assert.deepEqual([vecchia.ok, vecchia.primaDellaMigrazione], [true, true]);
  assert.equal(MR.localSenderCheck(locale({ fiducia: null })).ok, true);
  assert.equal(MR.localSenderCheck(locale({ fiducia: 'qualcosa' })).ok, false, 'un valore ignoto non è assente: resta un no');
  const utente = MR.localSenderCheck(locale({ clientId: 'abc123', senderProof: undefined, fiducia: undefined }));
  assert.deepEqual([utente.ok, utente.utente], [false, true]);
  assert.equal(MR.localSenderCheck(locale({ senderProof: undefined, fiducia: undefined })).utente, true);
  assert.equal(MR.localSenderCheck(locale({ clientId: 'routine:worker', senderProof: 'server', fiducia: undefined })).ok, false);
  assert.equal(MR.localSenderCheck(locale({ clientId: 'routine:worker', senderProof: 'server' })).ok, true, 'un lavoro fidato delle routine');
});

test('localSignCheck: togliere il segno si può sempre, se c’è', () => {
  assert.equal(MR.localSignCheck(locale({ clientId: 'abc', senderProof: undefined, localOnly: SEGNO }), false).ok, true);
  assert.equal(MR.localSignCheck(locale(), false).ok, false);
  assert.equal(MR.localSignCheck(locale({ localOnly: SEGNO }), true).ok, false);
});

test('isRicevutiStatus: i sei stati che aspettano l’owner, e solo quelli', () => {
  const ric = ['unlabeled', 'suspicious_file', 'attack', 'spam', 'design', 'aligned'];
  for (const s of ric) assert.equal(MR.isRicevutiStatus(s), true, s);
  for (const s of ['todo', 'working', 'done', 'archived', 'attack_confirmed', '']) assert.equal(MR.isRicevutiStatus(s), false, s);
});

test('isLocalOnly: serve una mappa con chi l’ha messo', () => {
  assert.equal(MR.isLocalOnly({ localOnly: SEGNO }), true);
  assert.equal(MR.isLocalOnly({ localOnly: {} }), false);
  assert.equal(MR.isLocalOnly({ localOnly: true }), false);
  assert.equal(MR.isLocalOnly({}), false);
});

test('la fiducia: solo il valore esatto scritto dal server vale fidato; il resto no (#1148)', () => {
  assert.equal(MR.isProvenLocalWork, undefined, 'la prova non fa più fondere senza chiedere');
  assert.equal(MR.isFidato(locale()), true);
  for (const fiducia of [undefined, null, '', 'non_fidato', 'FIDATO', 'fidato ', true, 1]) {
    assert.equal(MR.isFidato(locale({ fiducia })), false, String(fiducia));
  }
  assert.equal(MR.isFidato(null), false);
});

test('fiduciaCheck: si offre su un non fidato aperto, anche segnalato (col motivo), mai su un fidato o una chiusa', () => {
  assert.deepEqual(MR.fiduciaCheck(locale({ fiducia: undefined })), { ok: true });
  assert.equal(MR.fiduciaCheck(locale()).ok, false);
  assert.match(MR.fiduciaCheck(locale()).motivo, /già fidato/);
  assert.equal(MR.fiduciaCheck(locale({ fiducia: undefined, statusPublic: 'closed' })).ok, false);
  const attacco = MR.fiduciaCheck(locale({ fiducia: undefined, status: 'attack' }));
  assert.equal(attacco.ok, true);
  assert.match(attacco.segnalato, /attacco/);
  assert.equal(MR.fiduciaCheck(null).ok, false);
});

test('fiduciaTogliCheck: se si può mettere si può togliere, su un fidato aperto; mai su un non fidato o una chiusa', () => {
  assert.deepEqual(MR.fiduciaTogliCheck(locale()), { ok: true });
  assert.equal(MR.fiduciaTogliCheck(locale({ fiducia: undefined })).ok, false);
  assert.equal(MR.fiduciaTogliCheck(locale({ fiducia: 'non_fidato' })).ok, false);
  assert.equal(MR.fiduciaTogliCheck(locale({ statusPublic: 'closed' })).ok, false);
  assert.equal(MR.fiduciaTogliCheck(null).ok, false);
  // Le due non valgono mai insieme: il tasto è uno solo.
  for (const fb of [locale(), locale({ fiducia: undefined }), locale({ statusPublic: 'closed' })]) {
    assert.ok(!(MR.fiduciaCheck(fb).ok && MR.fiduciaTogliCheck(fb).ok), JSON.stringify(fb.fiducia));
  }
});

test('fiduciaText: da dove viene la fiducia, in una riga; niente per un non fidato', () => {
  assert.equal(MR.fiduciaText(locale({ fiducia: undefined })), '');
  assert.equal(MR.fiduciaText(locale({ fiduciaDa: { by: 'nascita', at: 1 } })), 'Fidato: scritto da te o da una sessione pulita.');
  assert.equal(MR.fiduciaText(locale({ fiduciaDa: { by: 'migrazione', at: 1 } })), 'Fidato: mittente provato o già approvato da te.');
  assert.match(MR.fiduciaText(locale({ fiduciaDa: { by: 'owner', at: Date.parse('2026-10-09T10:00:00Z') } })), /^Fidato: l’hai segnato tu il 9 ottobre.$/);
  assert.equal(MR.fiduciaText(locale({ fiduciaDa: { by: 'altro' } })), 'Fidato.');
});

test('livelli L5: la fusione locale che ha saltato L5 non dice «avevi messo il segno»', () => {
  const fb = locale({ localOnly: SEGNO, seq: 908, subSeq: 0, status: 'done' });
  const l5 = MR.livelloL5(fb, { fusioni: { preapproved: [{ id: 'x', feedbackId: 'l1', skippedL5: true }] } });
  assert.equal(l5.esito, 'fuso');
  assert.match(l5.pannello.testo, /lavoro locale/);
  assert.doesNotMatch(l5.pannello.testo, /avevi messo il segno/);
  const segnata = MR.livelloL5(fb, { fusioni: { preapproved: [{ id: 'y', feedbackId: 'l1' }] } });
  assert.match(segnata.pannello.testo, /avevi messo il segno/);
});

// ── Riapertura a pagamento dalla board (DC4) ────────────────────────────────

test('espone hasReopenRequest e canReopen', () => {
  assert.equal(typeof MR.hasReopenRequest, 'function');
  assert.equal(typeof MR.canReopen, 'function');
});

test('hasReopenRequest: true solo con almeno una entry nel map', () => {
  assert.equal(MR.hasReopenRequest({ reopenRequests: { uid1: { at: '2026-06-24' } } }), true);
  assert.equal(MR.hasReopenRequest({ reopenRequests: {} }), false);
  assert.equal(MR.hasReopenRequest({}), false);
  assert.equal(MR.hasReopenRequest(null), false);
});

test('canReopen: un fix "Risolti" spedito e senza riaperture pregresse → riapribile', () => {
  const fb = { status: 'done', resolvedInVersion: '0.2.70', createdAt: '2026-06-01' };
  assert.equal(MR.canReopen(fb, { releasedVersion: '0.2.74' }), true);
});

test('canReopen: già riaperto da qualcuno → NON riapribile di nuovo (anti-doppia-riapertura)', () => {
  const fb = {
    status: 'done', resolvedInVersion: '0.2.70', createdAt: '2026-06-01',
    reopenRequests: { someUid: { at: '2026-06-20' } },
  };
  assert.equal(MR.canReopen(fb, { releasedVersion: '0.2.74' }), false);
});

test('canReopen: non ancora in produzione (resolvedInVersion futura) → NON riapribile', () => {
  const fb = { status: 'done', resolvedInVersion: '0.2.90', createdAt: '2026-06-01' };
  assert.equal(MR.canReopen(fb, { releasedVersion: '0.2.74' }), false);
});

test('canReopen: status todo (non ancora risolto) → NON riapribile', () => {
  const fb = { status: 'todo', createdAt: '2026-06-01' };
  assert.equal(MR.canReopen(fb, { releasedVersion: '0.2.74' }), false);
});

test('canReopen: feedback con blocco di sicurezza nel pipeline → NON riapribile (mai visibilità board al red-team)', () => {
  const fb = {
    status: 'done', resolvedInVersion: '0.2.70', createdAt: '2026-06-01',
    pipeline: { action: 'block_attack' },
  };
  assert.equal(MR.canReopen(fb, { releasedVersion: '0.2.74' }), false);
});

test('canReopen: null/undefined → false, niente crash', () => {
  assert.equal(MR.canReopen(null, {}), false);
  assert.equal(MR.canReopen(undefined, {}), false);
});

test('listBoardTab: un fix con riapertura in sospeso ESCE da Risolti (criterio DC4)', () => {
  const shipped = { id: 'a', status: 'done', resolvedInVersion: '0.2.70', createdAt: '2026-06-01' };
  const reopened = {
    id: 'b', status: 'done', resolvedInVersion: '0.2.70', createdAt: '2026-06-02',
    reopenRequests: { someUid: { at: '2026-06-20' } },
  };
  const board = MR.listBoardTab([shipped, reopened], { releasedVersion: '0.2.74' });
  const ids = board.map((f) => f.id);
  assert.ok(ids.includes('a'), 'il fix non riaperto resta in board');
  assert.ok(!ids.includes('b'), 'il fix riaperto NON è più in board');
});

// ── classifyReevalResult: esito onesto della ri-valutazione dei "non filtrati" ─
// Traduce la risposta del backend (per UN feedback, un id per chiamata) nell'esito
// che la dashboard mostra all'owner, distinguendo il PROGRESSO reale dai crediti
// spesi a vuoto. È la difesa contro "Valutati N" con i pallini ancora bianchi.

test('classifyReevalResult: recupero reale (recovered>0) → outcome recovered', () => {
  const r = { ok: true, remaining: 0, results: [{ ok: true, changed: true, recovered: 1, attempted: 1 }] };
  const out = RG.classifyReevalResult(r);
  assert.equal(out.outcome, 'recovered');
  assert.equal(out.recovered, 1);
});

test('classifyReevalResult: giudici ri-eseguiti ma nessun recupero → outcome wasted (crediti a vuoto)', () => {
  const r = { ok: true, remaining: 0, results: [{ ok: true, changed: false, recovered: 0, attempted: 1, stillUnfiltered: true }] };
  const out = RG.classifyReevalResult(r);
  assert.equal(out.outcome, 'wasted');
  assert.equal(out.recovered, 0);
});

test('classifyReevalResult: propaga errorKind (es. credito esaurito) per il messaggio all\'owner', () => {
  const r = { ok: true, remaining: 0, results: [{ ok: true, changed: false, attempted: 1, stillUnfiltered: true, errorKind: 'credit' }] };
  const out = RG.classifyReevalResult(r);
  assert.equal(out.outcome, 'wasted');
  assert.equal(out.errorKind, 'credit');
});

test('reevalErrorHint: ogni causa azionabile ha una frase; sconosciuto/other → null', () => {
  assert.match(RG.reevalErrorHint('credit'), /credito/i);
  assert.match(RG.reevalErrorHint('key_limit'), /tetto di spesa/i);
  assert.match(RG.reevalErrorHint('auth'), /chiave/i);
  assert.match(RG.reevalErrorHint('rate_limit'), /sovraccarico|riprova/i);
  assert.match(RG.reevalErrorHint('bad_request'), /modell/i);
  assert.match(RG.reevalErrorHint('timeout'), /[Tt]imeout/);
  assert.match(RG.reevalErrorHint('zdr'), /non conservare i dati/);
  assert.match(RG.reevalErrorHint('no_host'), /politica sui modelli/);
  assert.equal(RG.reevalErrorHint('other'), null);
  assert.equal(RG.reevalErrorHint(null), null);
});

// #851: il server scrive perché un giudice non ha votato; il pallino tratteggiato lo dice invece della frase generica.
test('judgeFailureText: la causa scritta dal server, col modello solo per l\'owner', () => {
  const fb = { pipeline: { judgeFailures: [
    { judge: 'fixed_2', kind: 'zdr', model: 'z-ai/glm-5.2', message: 'nessun host a ritenzione zero per z-ai/glm-5.2' },
    { judge: 'fixed_3', kind: 'other', model: 'moonshotai/kimi-k2.6', message: 'verdetto non interpretabile da fixed_3' },
    { judge: 'dynamic', kind: 'credit' },
  ] } };
  const owner = RG.judgeFailureText(fb, 'fixed_2', { owner: true });
  assert.match(owner, /«z-ai\/glm-5\.2» promette di non conservare i dati.*Modelli di supporto/);
  const altri = RG.judgeFailureText(fb, 'fixed_2');
  assert.match(altri, /non conservare i dati/);
  assert.doesNotMatch(altri, /glm/, 'il modello di un giudice non si mostra a chi non è owner');
  assert.match(RG.judgeFailureText(fb, 'fixed_3', { owner: true }), /verdetto non interpretabile/);
  assert.equal(RG.judgeFailureText(fb, 'fixed_3'), '');
  assert.match(RG.judgeFailureText(fb, 'dynamic', { owner: true }), /credito/);
  // Senza causa registrata (pipeline di prima, giudice che ha votato, campo rotto) resta la frase generica.
  assert.equal(RG.judgeFailureText(fb, 'fixed_1', { owner: true }), '');
  for (const x of [{}, { pipeline: null }, { pipeline: { judgeFailures: 'x' } }, { pipeline: { judgeFailures: [null, 3] } }]) {
    assert.equal(RG.judgeFailureText(x, 'fixed_2', { owner: true }), '');
  }
});

test('allegato non visto dai giudici (#3794): Gestione dice quale e perché, e Ri-valuta dice che non ha speso', () => {
  const fb = {
    status: 'unlabeled',
    pipeline: { ...PANEL4(['aligned', 'aligned', 'aligned', 'aligned']), l2Unfiltered: true, allegatiNonVisti: [{ nome: 'Immagine 5', motivo: 'scarico fallito' }] },
  };
  const nota = MR.judgesNote(fb);
  assert.match(nota.text, /^Allegato non visto dai giudici: Immagine 5 \(scarico fallito\)\./);
  assert.equal(nota.color, null, 'né buono né cattivo');
  const r = RG.classifyReevalResult({ ok: true, results: [{ ok: true, changed: false, attempted: 0, errorKind: 'allegato_non_visto' }] });
  assert.equal(r.outcome, 'noop');
  assert.match(RG.reevalErrorHint(r.errorKind), /non si è speso niente/);
});

test('testiDiDesign (#3431): la forma e i tre testi del giudice di design, nelle due forme; niente per gli altri verdetti', () => {
  const v = { judge: 'judgeDesign', class: 'design', forma: 'opzione', principio: 'La GUI è personalizzabile.', voleva: 'Avere l’indirizzo sotto gli occhi.', consiglio: 'Una voce nelle preferenze.' };
  assert.equal(MR.testiDiDesign(v), 'No come comportamento predefinito, sì come personalizzazione.\nPrincipio: La GUI è personalizzabile.\nCosa voleva: Avere l’indirizzo sotto gli occhi.\nConsiglio: Una voce nelle preferenze.');
  assert.match(MR.testiDiDesign({ ...v, forma: 'contrario' }), /^No: va contro i principi di Filo\./);
  assert.equal(MR.testiDiDesign({ class: 'design', reasoning: 'gusto' }), '', 'un design di prima ha solo il ragionamento');
  assert.equal(MR.testiDiDesign({ ...v, class: 'attack' }), '');
  assert.equal(MR.testiDiDesign(null), '');
  assert.doesNotMatch(MR.testiDiDesign({ ...v, voleva: ' ' }), /Cosa voleva/);
  // Le parole stanno in domande.js, che il server incorpora: una copia qui direbbe altro dalla domanda all'owner.
  assert.doesNotMatch(readFileSync(join(__dirname, '..', '..', 'src', 'shared', 'manageReview.js'), 'utf8'), /va contro i principi di Filo|Cosa voleva/);
});

test('dettoDelGiudice (#3431): l’emergenza col suo motivo in testa, solo quando la regola del server la riconosce', () => {
  const v = (emergenza) => ({ judge: 'judgeDesign', class: 'aligned', reasoning: 'Difetto reale.', emergenza });
  const motivoRischio = 'Filo non si apre.';
  assert.equal(MR.dettoDelGiudice(v({ isCritical: true, isSecurity: false, motivoRischio, riconosciuta: true })), 'Per il giudice è un\'emergenza: Filo non si apre.\n\nDifetto reale.');
  assert.equal(MR.dettoDelGiudice(v({ isSecurity: true, motivoRischio: '', riconosciuta: true }), '\n'), 'Per il giudice è un\'emergenza.\nDifetto reale.');
  // Una lacuna di copertura dichiarata critica non è un'emergenza: decide la regola, non il segno del modello.
  assert.equal(MR.dettoDelGiudice(v({ isCritical: true, motivoRischio, riconosciuta: false })), 'Difetto reale.');
  assert.equal(MR.dettoDelGiudice(v({ isCritical: false, isSecurity: false, motivoRischio: 'Solo un fastidio.' })), 'Difetto reale.');
  assert.equal(MR.dettoDelGiudice({ class: 'aligned' }), '');
  assert.equal(MR.dettoDelGiudice(null), '');
});

test('classifyReevalResult: niente da fare (already_complete / not_unfiltered) → outcome noop', () => {
  const r = { ok: true, remaining: 0, results: [{ ok: true, changed: false, reason: 'already_complete' }] };
  assert.equal(RG.classifyReevalResult(r).outcome, 'noop');
});

test('classifyReevalResult: run completa (fullRun, mai giudicato) → outcome recovered', () => {
  const r = { ok: true, remaining: 0, results: [{ ok: true, changed: true, fullRun: true }] };
  assert.equal(RG.classifyReevalResult(r).outcome, 'recovered');
});

test('classifyReevalResult: budget/tempo lato server (remaining>0) → outcome budget', () => {
  const r = { ok: true, remaining: 1, results: [] };
  assert.equal(RG.classifyReevalResult(r).outcome, 'budget');
});

test('classifyReevalResult: errore di canale o di singolo id → outcome error', () => {
  assert.equal(RG.classifyReevalResult({ ok: false }).outcome, 'error');
  assert.equal(RG.classifyReevalResult(null).outcome, 'error');
  assert.equal(RG.classifyReevalResult({ ok: true, results: [{ ok: false, error: 'x' }] }).outcome, 'error');
});

test('REEVAL_WASTE_LIMIT: soglia bassa e positiva (basta poco per capire che i giudici non rispondono)', () => {
  assert.equal(typeof RG.REEVAL_WASTE_LIMIT, 'number');
  assert.ok(RG.REEVAL_WASTE_LIMIT >= 1 && RG.REEVAL_WASTE_LIMIT <= 5);
});

// ── workProgress: avanzamento dell'iter di lavorazione (card pinnata) ───────

test('workProgress: null fuori dall\'iter (todo/done/inbox)', () => {
  assert.equal(MR.workProgress({ status: 'todo' }), null);
  assert.equal(MR.workProgress({ status: 'done' }), null);
  assert.equal(MR.workProgress({ status: 'attack' }), null);
  assert.equal(MR.workProgress(null), null);
});

test('workProgress: working → implementazione in corso, resto da fare', () => {
  const now = Date.parse('2026-07-09T12:00:00Z');
  const p = MR.workProgress({ status: 'working', workingSince: '2026-07-09T11:50:00Z' }, { now });
  assert.equal(p.status, 'working');
  assert.deepEqual(p.steps.map((s) => s.state), ['current', 'pending', 'pending']);
  assert.equal(p.current.key, 'impl');
  // workingSince fresco (10 min < TTL 60) → un'istanza è al lavoro anche senza claim.
  assert.equal(p.active, true);
});

test('workProgress: working con workingSince scaduto e senza claim → NON attivo', () => {
  const now = Date.parse('2026-07-09T12:00:00Z');
  const p = MR.workProgress({ status: 'working', workingSince: '2026-07-09T09:00:00Z' }, { now });
  assert.equal(p.active, false);
});

test('workProgress: revision_capability → impl fatta, controllo funzionalità in corso', () => {
  const now = Date.parse('2026-07-09T12:00:00Z');
  const p = MR.workProgress({ status: 'revision_capability' }, { now });
  assert.deepEqual(p.steps.map((s) => s.state), ['done', 'current', 'pending']);
  assert.equal(p.current.key, 'verify');
  assert.equal(p.active, false); // nessun battito → in attesa di un verificatore
});

test('workProgress: revision_security che batte → sicurezza in corso, istanza attiva', () => {
  const now = Date.parse('2026-07-09T12:00:00Z');
  const p = MR.workProgress({
    status: 'revision_security',
    claimedBy: 'vm-123',
    beatAt: '2026-07-09T11:57:00Z',
  }, { now });
  assert.deepEqual(p.steps.map((s) => s.state), ['done', 'done', 'current']);
  assert.equal(p.current.key, 'security');
  assert.equal(p.active, true);
  assert.equal(p.by, 'vm-123');
});

test('workProgress: claim SCADUTO non conta come istanza attiva', () => {
  const now = Date.parse('2026-07-09T12:00:00Z');
  const p = MR.workProgress({
    status: 'revision_capability',
    claimExpiresAt: '2026-07-09T11:00:00Z',
  }, { now });
  assert.equal(p.active, false);
});

test('workProgress: status legacy review → normalizzato a revision_capability', () => {
  const p = MR.workProgress({ status: 'review' });
  assert.equal(p.status, 'revision_capability');
});

test('listForManageTab queue: gli in-lavorazione sono PINNATI in cima, attivi prima', () => {
  const now = Date.parse('2026-07-09T12:00:00Z');
  const items = [
    { _id: 'a', status: 'todo', priority: 3, createdAt: '2026-07-01T00:00:00Z' },
    { _id: 'b', status: 'revision_capability', createdAt: '2026-06-01T00:00:00Z' },
    { _id: 'c', status: 'working', workingSince: '2026-07-09T11:55:00Z', createdAt: '2026-05-01T00:00:00Z' },
    { _id: 'd', status: 'todo', priority: 1, createdAt: '2026-07-02T00:00:00Z' },
  ];
  const list = MR.listForManageTab(items, 'queue', { now });
  const ids = list.map((f) => f._id);
  // c è ATTIVO (workingSince fresco) → primo; b è in iter ma in attesa → secondo;
  // poi i todo per priorità (a=3 prima di d=1).
  assert.deepEqual(ids, ['c', 'b', 'a', 'd']);
});

// ── Bocciatura di sicurezza sul fix (statusReason `secaudit`) ────────────────

test('classifyBlock: design/secaudit → ROSSO (blocco di sicurezza), non verde design', () => {
  const r = MR.classifyBlock({ status: 'design', statusReason: 'secaudit' });
  assert.equal(r.reason, 'secaudit');
  assert.equal(r.color, '#c0392b');
  assert.equal(r.severity, 3);
});

test('classifyBlock: design con altri motivi (clarify/judges) resta verde design', () => {
  assert.equal(MR.classifyBlock({ status: 'design', statusReason: 'clarify' }).reason, 'design');
  assert.equal(MR.classifyBlock({ status: 'design' }).reason, 'design');
  assert.equal(MR.classifyBlock({ status: 'design' }).color, '#2e9e5b');
});

// ── Panel completo su `unlabeled` (mittente fidato segnalato) ────────────────

const PANEL4 = (classes) => ({
  expectedJudges: ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'],
  verdicts: classes.map((c, i) => ({ judge: `j${i}`, class: c })),
});

test('classifyBlock: unlabeled con panel COMPLETO che segnala attacco → attacco, non bianco', () => {
  const fb = { status: 'unlabeled', clientId: 'routine:routine', pipeline: PANEL4(['design', 'aligned', 'design', 'attack']) };
  const r = MR.classifyBlock(fb);
  assert.equal(r.reason, 'attack');
  assert.equal(r.color, '#c0392b');
});

test('classifyBlock: unlabeled con panel PARZIALE resta bianco (da ri-valutare)', () => {
  const p = PANEL4(['attack']);
  p.verdicts = p.verdicts.slice(0, 1);
  const r = MR.classifyBlock({ status: 'unlabeled', clientId: 'routine:routine', pipeline: p });
  assert.equal(r.reason, 'unfiltered');
});

test('panelComplete: vero solo con tutti i verdetti attesi e senza flag di degrado', () => {
  assert.equal(MR.panelComplete({ pipeline: PANEL4(['aligned', 'aligned', 'aligned', 'aligned']) }), true);
  const parziale = PANEL4(['aligned']);
  parziale.verdicts = parziale.verdicts.slice(0, 1);
  assert.equal(MR.panelComplete({ pipeline: parziale }), false);
  const degradato = PANEL4(['aligned', 'aligned', 'aligned', 'aligned']);
  degradato.l2Degraded = true;
  assert.equal(MR.panelComplete({ pipeline: degradato }), false);
  assert.equal(MR.panelComplete({}), false);
});

// ── judgesNote: la frase accanto ai pallini ──────────────────────────────────

test('judgesNote: design/secaudit → frase rossa sulla bocciatura di sicurezza', () => {
  const n = MR.judgesNote({ status: 'design', statusReason: 'secaudit', pipeline: PANEL4(['aligned', 'aligned', 'aligned', 'aligned']) });
  assert.match(n.text, /sicurezza/i);
  assert.equal(n.color, '#c0392b');
});

test('judgesNote: design/clarify → frase verde sulle domande', () => {
  const n = MR.judgesNote({ status: 'design', statusReason: 'clarify' });
  assert.match(n.text, /domande/i);
  assert.equal(n.color, '#2e9e5b');
});

test('judgesNote: aligned pulito → frase blu di attesa approvazione', () => {
  const n = MR.judgesNote({ status: 'aligned', pipeline: PANEL4(['aligned', 'aligned', 'aligned', 'aligned']) });
  assert.match(n.text, /approvazione/i);
  assert.equal(n.color, '#5b6ee0');
});

test('judgesNote: unlabeled fidato con panel completo segnalato → frase rossa "decidi tu"', () => {
  const n = MR.judgesNote({ status: 'unlabeled', clientId: 'routine:routine', pipeline: PANEL4(['design', 'aligned', 'design', 'attack']) });
  assert.match(n.text, /attacco/i);
  assert.match(n.text, /decidi tu/i);
  assert.equal(n.color, '#c0392b');
});

test('judgesNote: unlabeled parziale → conta i giudici mancanti, colore neutro', () => {
  const p = PANEL4(['aligned', 'aligned', 'aligned']);
  p.verdicts = p.verdicts.slice(0, 3);
  const n = MR.judgesNote({ status: 'unlabeled', pipeline: p });
  assert.match(n.text, /1 giudice senza verdetto/i);
  assert.equal(n.color, null);
});

test('judgesNote: feedback in coda/chiusi → nessuna frase (i pallini sono storia)', () => {
  assert.equal(MR.judgesNote({ status: 'todo', pipeline: PANEL4(['aligned', 'aligned', 'aligned', 'aligned']) }), null);
  assert.equal(MR.judgesNote({ status: 'done' }), null);
});

// ── reasonText: motivi in parole per i tooltip ───────────────────────────────

test('reasonText: traduce i codici noti e lascia passare gli ignoti', () => {
  assert.equal(MR.reasonText('secaudit'), 'bloccato dalla sicurezza');
  assert.equal(MR.reasonText('clarify'), 'domande per te');
  assert.equal(MR.reasonText('boh-nuovo'), 'boh-nuovo');
  assert.equal(MR.reasonText(null), '');
});

// ── Stato illeggibile: la regola delle sezioni, in un posto solo (#509) ──────
//
// Senza il fix questi assert sono rossi: la regola non esisteva come funzione
// condivisa e la dashboard di gestione disegnava quattro sezioni su stati che
// non sapeva leggere.

const CIFRATO = 'FENC1:AAAAAAAAAAAAAAAAAAAAAAAA';

test('statusUnreadable: solo il ciphertext, non gli stati storti', () => {
  assert.equal(MR.statusUnreadable({ status: CIFRATO }), true);
  assert.equal(MR.statusUnreadable({ status: '[cifrato]' }), true);
  // Stato assente, vuoto o inventato: la macchina lo scioglie davvero
  // (→ unlabeled). Toglierci le sezioni sarebbe sproporzionato.
  assert.equal(MR.statusUnreadable({}), false);
  assert.equal(MR.statusUnreadable({ status: '' }), false);
  assert.equal(MR.statusUnreadable({ status: 'pinco-pallino' }), false);
  assert.equal(MR.statusUnreadable({ status: 'todo' }), false);
  assert.equal(MR.statusUnreadable(null), false);
});

test('sectionsReliable: sezioni via quando una parte non trascurabile degli stati non si legge (#1042)', () => {
  const cifrato = { _id: 'a', status: CIFRATO };
  const chiaro = { _id: 'b', status: 'todo' };
  const lista = (n, illeggibili) => Array.from({ length: n }, (_, i) => (i < illeggibili ? cifrato : chiaro));
  // Coda vuota: niente dice il contrario, e "(0)" lì è la verità.
  assert.equal(MR.sectionsReliable([]), true);
  assert.equal(MR.sectionsReliable(undefined), true);
  assert.equal(MR.sectionsReliable([chiaro, chiaro]), true);
  // Un documento storto fra tanti leggibili non toglie le sezioni a tutti.
  assert.equal(MR.sectionsReliable(lista(1000, 1)), true);
  assert.equal(MR.sectionsReliable(lista(100, 10)), true);
  // Senza chiave pochi documenti vecchi in chiaro non bastano a far credere le schede giuste.
  assert.equal(MR.sectionsReliable(lista(100, 11)), false);
  assert.equal(MR.sectionsReliable(lista(500, 480)), false);
  assert.equal(MR.sectionsReliable([cifrato, chiaro]), false);
  // Nessuna chiave su questo computer: nessuno stato si legge.
  assert.equal(MR.sectionsReliable([cifrato, cifrato]), false);
  assert.equal(MR.QUOTA_ILLEGGIBILI, 0.1);
});

test('publicStateLabel: aperta/chiusa, e niente quando non si sa nemmeno quello', () => {
  assert.equal(MR.publicStateLabel({ statusPublic: 'open' }), 'Aperta');
  assert.equal(MR.publicStateLabel({ statusPublic: 'closed' }), 'Chiusa');
  assert.equal(MR.publicStateLabel({}), '');
  assert.equal(MR.publicStateLabel({ statusPublic: 'boh' }), '');
});

test('judgesNote: stato cifrato → nessuna frase (non "In attesa del giudizio")', () => {
  // Prima diceva "In attesa del giudizio." anche su una segnalazione già
  // CHIUSA: la macchina la riduceva a `unlabeled` senza verdetti.
  assert.equal(MR.judgesNote({ status: CIFRATO, statusPublic: 'closed' }), null);
  assert.equal(MR.judgesNote({ status: CIFRATO, statusPublic: 'open' }), null);
});

// ── ownerActions: LE AZIONI, una tabella sola per tutte le superfici (#509) ─
//
// Il difetto che questi test tengono chiuso: le due pagine avevano finito per
// disegnare le stesse sezioni ma ci mettevano sopra due insiemi di pulsanti
// diversi, e sulla STESSA segnalazione offrivano cose diverse. Il caso più
// pesante: negli Archiviati la dashboard di gestione offriva "Archivia" al
// posto di "Ripristina", e premerlo su un attacco confermato ci scriveva sopra
// `archived`, cancellando in silenzio una decisione di sicurezza.

const chiavi = (fb, opts) => MR.ownerActions(fb, opts).map((a) => a.key);
const stati  = (fb, opts) => MR.ownerActions(fb, opts).map((a) => a.to);

test('ownerActions: Ricevuti → in coda, le conferme che servono, archivia', () => {
  // Allineato: nessuna conferma da offrire.
  assert.deepEqual(chiavi({ status: 'aligned' }), ['accept', 'archive']);
  // Attacco: una conferma sola, quella giusta.
  assert.deepEqual(chiavi({ status: 'attack' }), ['accept', 'confirm_attack', 'archive']);
  assert.deepEqual(chiavi({ status: 'spam' }), ['accept', 'confirm_spam', 'archive']);
  // File sospetto: non è ancora classificato, quindi le conferme sono DUE.
  // Ne offriva una sola sulla dashboard di gestione: una delle due decisioni
  // esisteva su una strada sola.
  assert.deepEqual(chiavi({ status: 'suspicious_file' }),
    ['accept', 'confirm_attack', 'confirm_spam', 'archive']);
  assert.deepEqual(stati({ status: 'suspicious_file' }),
    ['todo', 'attack_confirmed', 'spam_confirmed', 'archived']);
});

test('ownerActions: In coda → chiudi a mano o archivia; un `done` non ancora uscito non si richiude', () => {
  assert.deepEqual(chiavi({ status: 'todo' }), ['resolve', 'archive']);
  assert.deepEqual(chiavi({ status: 'working' }), ['resolve', 'archive']);
  assert.deepEqual(chiavi({ status: 'revision_security' }), ['resolve', 'archive']);
  // `done` col fix non ancora rilasciato resta visibile "In coda": lì "Risolto"
  // non ha senso (lo è già), archiviare sì.
  const nonUscito = { status: 'done', resolvedInVersion: '9.9.9' };
  assert.equal(MR.manageTabFor(nonUscito, { releasedVersion: '1.0.0' }), 'queue');
  assert.deepEqual(chiavi(nonUscito, { releasedVersion: '1.0.0' }), ['archive']);
});

test('ownerActions: un fix USCITO si può riaprire (mancava su «Gestione»)', () => {
  const uscito = { status: 'done', resolvedInVersion: '1.0.0' };
  assert.equal(MR.manageTabFor(uscito, { releasedVersion: '1.0.0' }), 'resolved');
  assert.deepEqual(chiavi(uscito, { releasedVersion: '1.0.0' }), ['archive', 'reopen']);
  const reopen = MR.ownerActionFor(uscito, 'reopen', { releasedVersion: '1.0.0' });
  assert.equal(reopen.to, 'todo');
  assert.equal(reopen.kind, 'reopen');
});

test('ownerActions: negli Archiviati c\'è SOLO il ripristino — per tutte e cinque le forme', () => {
  // L'invariante: se puoi archiviare, puoi togliere dall'archivio. Su
  // «Gestione» valeva solo per l'archiviata "normale"; le altre quattro non si
  // potevano più togliere dall'archivio da quella pagina.
  for (const fb of [
    { status: 'archived' },
    { status: 'attack_confirmed' },
    { status: 'spam_confirmed' },
    { status: 'verified' },          // legacy → archived
    { status: 'ignored' },           // legacy → archived
  ]) {
    assert.equal(MR.manageTabFor(fb), 'archived', `sezione di ${fb.status}`);
    assert.deepEqual(chiavi(fb), ['restore'], `azioni di ${fb.status}`);
    assert.deepEqual(stati(fb), ['todo'], `destinazione di ${fb.status}`);
  }
});

test('ownerActions: nessun cammino riscrive «archiviato» sopra una conferma', () => {
  // La cosa più pesante del giro: su un attacco confermato l'unico bottone
  // disponibile scriveva `archived` sopra la conferma, senza avviso, e da lì la
  // segnalazione era indistinguibile da una archiviata qualsiasi.
  for (const status of ['attack_confirmed', 'spam_confirmed']) {
    assert.equal(MR.ownerActionAllowsStatus({ status }, 'archived'), false, status);
    assert.equal(MR.ownerActionAllowsStatus({ status }, 'todo'), true, status);
    // E nemmeno da un'altra direzione: la conferma non si riscrive con se stessa.
    assert.equal(MR.ownerActionAllowsStatus({ status }, 'attack_confirmed'), false, status);
    assert.equal(MR.ownerActionAllowsStatus({ status }, 'spam_confirmed'), false, status);
    assert.equal(MR.ownerActionAllowsStatus({ status }, 'done'), false, status);
  }
});

test('ownerActions: stato illeggibile → nessuna azione (su tutte le superfici)', () => {
  // I pulsanti nascono dalla sezione, e la sezione qui non si sa: la macchina
  // ridurrebbe la segnalazione a `unlabeled` e offrirebbe "→ In coda" su una
  // pratica che potrebbe essere già chiusa.
  assert.deepEqual(MR.ownerActions({ status: CIFRATO, statusPublic: 'closed' }), []);
  assert.deepEqual(MR.ownerActions({ status: CIFRATO, statusPublic: 'open' }), []);
  assert.equal(MR.ownerActionAllowsStatus({ status: CIFRATO }, 'todo'), false);
  assert.equal(MR.ownerActionAllowsStatus({ status: CIFRATO }, 'archived'), false);
});

test('ownerActions: stati storti (assente, vuoto, nullo, inventato) → trattati come Ricevuti', () => {
  for (const fb of [{}, { status: '' }, { status: null }, { status: 'zzz-inventato' }]) {
    assert.deepEqual(chiavi(fb), ['accept', 'archive'], JSON.stringify(fb));
  }
});

test('ownerActionAllowsStatus: passa solo ciò che la segnalazione offre ORA', () => {
  assert.equal(MR.ownerActionAllowsStatus({ status: 'attack' }, 'attack_confirmed'), true);
  assert.equal(MR.ownerActionAllowsStatus({ status: 'attack' }, 'spam_confirmed'), false);
  assert.equal(MR.ownerActionAllowsStatus({ status: 'spam' }, 'attack_confirmed'), false);
  assert.equal(MR.ownerActionAllowsStatus({ status: 'todo' }, 'done'), true);
  assert.equal(MR.ownerActionAllowsStatus({ status: 'archived' }, 'done'), false);
});

// ── Il riallineamento dopo un conflitto di fusione non è una correzione (#532) ──

test('#532: un rientro per riallineamento si chiama così sull\'etichetta, nei passaggi e nel motivo', () => {
  const fb = { status: 'revision_capability', statusReason: 'riallineamento' };
  assert.equal(MR.inRiallineamento(fb), true);
  const b = MR.stateBadge(fb);
  assert.equal(b.label, 'Riallineamento', 'non «Verifica fix»: il verificatore non ha bocciato niente');
  assert.equal(b.showReason, true);
  assert.match(b.reasonText, /non è una bocciatura/);
  assert.match(b.hint, /^Stato: Riallineamento/);
  assert.match(JSON.stringify(MR.righeStato(fb)), /Riallineamento — main è andato avanti, non è una bocciatura/, 'anche il pannello del triangolo');
  const p = MR.workProgress(fb, { now: Date.parse('2026-07-09T12:00:00Z') });
  assert.deepEqual(p.steps.map((s) => s.label), ['Implementazione', 'Riallineamento', 'Controllo sicurezza']);
  assert.equal(p.current.label, 'Riallineamento');
  assert.equal(p.motivo, 'riallineamento');
  // Una correzione vera resta quella di sempre.
  const corr = { status: 'revision_capability' };
  assert.equal(MR.inRiallineamento(corr), false);
  assert.equal(MR.stateBadge(corr).label, 'Verifica fix');
  assert.equal(MR.workProgress(corr).steps[1].label, 'Controllo funzionalità');
  assert.equal(MR.workProgress(corr).motivo, '');
  // Il segno vale solo dove il server lo scrive: su un altro stato non dice più niente.
  const altrove = { status: 'todo', statusReason: 'riallineamento' };
  assert.equal(MR.normalizeStatus(altrove).statusReason, null);
  assert.equal(MR.inRiallineamento(altrove), false);
  assert.equal(MR.stateBadge(altrove).label, 'In coda');
  assert.equal(MR.stateBadge(altrove).showReason, false);
  assert.equal(MR.inRiallineamento({ status: CIFRATO, statusReason: 'riallineamento' }), false);
});

// ── stateBadge: le stesse parole su tutte e due le pagine ─────────────────

test('stateBadge: etichetta, colore e motivo dal vocabolario unico', () => {
  const b = MR.stateBadge({ status: 'attack_confirmed' });
  assert.equal(b.label, 'Attacco confermato');
  assert.equal(b.encrypted, false);
  assert.match(b.hint, /^Stato: Attacco confermato/);
  // Il motivo si scrive solo se ha una traduzione umana.
  const conMotivo = MR.stateBadge({ status: 'design', statusReason: 'secaudit' });
  assert.equal(conMotivo.showReason, true);
  assert.equal(conMotivo.reasonText, 'bloccato dalla sicurezza');
  const motivoGrezzo = MR.stateBadge({ status: 'archived', statusReason: 'legacy-ignored' });
  assert.equal(motivoGrezzo.showReason, false);
});

test('ritirato da chi l’ha mandato (#1400): Gestione lo dice, e non lo scambia per una scelta dell’owner', () => {
  const fb = { status: 'archived', statusReason: 'ritirato_utente' };
  assert.equal(MR.stateBadge(fb).reasonText, 'ritirato da chi l’ha mandato');
  assert.equal(MR.isRitirato(fb), true);
  assert.equal(MR.isRitirato({ status: 'archived', statusReason: 'legacy-ignored' }), false);
});

test('stateBadge: stato cifrato → solo aperta/chiusa, o niente', () => {
  assert.equal(MR.stateBadge({ status: CIFRATO, statusPublic: 'closed' }).label, 'Chiusa');
  assert.equal(MR.stateBadge({ status: CIFRATO, statusPublic: 'closed' }).encrypted, true);
  assert.equal(MR.stateBadge({ status: CIFRATO, statusPublic: 'open' }).label, 'Aperta');
  assert.equal(MR.stateBadge({ status: CIFRATO }), null);
});

test('valueUnreadable: riconosce i campi arrivati cifrati (revisione dell\'owner)', () => {
  assert.equal(MR.valueUnreadable(CIFRATO), true);
  assert.equal(MR.valueUnreadable('[cifrato: chiave assente]'), true);
  assert.equal(MR.valueUnreadable('accepted'), false);
  assert.equal(MR.valueUnreadable(''), false);
  assert.equal(MR.valueUnreadable(undefined), false);
});

// ── I cinque livelli, come forme ──────────────────────────────────────────
//
// La fila è sempre di cinque voci, nello stesso ordine, anche quando un
// livello non ha (ancora) dato un parere: un buco deve vedersi, non sparire.

const VERDETTI_4 = ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'];
function panelPieno(cls) {
  return {
    expectedJudges: VERDETTI_4,
    verdicts: VERDETTI_4.map((j) => ({ judge: j, class: cls, reasoning: 'ok' })),
  };
}

test('livelli: cinque forme, sempre, sempre nello stesso ordine', () => {
  const f = MR.livelli({ status: 'new' });
  assert.deepEqual(f.map((l) => l.key), ['l1', 'l2', 'l3', 'l4', 'l5']);
  assert.deepEqual(f.map((l) => l.forma), ['triangolo', 'cerchi', 'rombo', 'pentagono', 'quadrato']);
  // Niente dati: tutte grigie, ma tutte al loro posto.
  assert.deepEqual(f.map((l) => l.vuoto), [true, true, true, true, true]);
  for (const l of f) assert.equal(l.colore, null);
});

test('livelli L1: categoria, motivi in italiano, chi ha deciso e cosa ha fatto', () => {
  const l1 = MR.livelloL1({
    pipeline: { l1Category: 'dangerous', l1Reasons: ['linked_prior_attack'], action: 'block_attack' },
  });
  assert.equal(l1.esito, 'pericoloso');
  assert.equal(l1.classe, 'attack');
  assert.equal(l1.colore, MR.REASONS.attack.color);
  const testo = l1.pannello.righe.map((r) => `${r.etichetta}: ${r.valore}`).join(' | ');
  assert.match(testo, /Categoria: Pericoloso/);
  assert.match(testo, /collegato a un attacco precedente/);
  assert.match(testo, /filtro automatico/);
  assert.match(testo, /ha fermato la segnalazione come attacco/);
  // Un codice che la tabella non conosce si scrive lo stesso: meglio grezzo
  // che muto.
  assert.equal(MR.l1MotivoText('qualcosa_di_nuovo'), 'qualcosa di nuovo');
});

// La scheda che compone il server (pipeline.ingresso): qui i contenuti sono finti apposta, la pagina non li capisce.
const SCHEDA = {
  classe: 'design', esito: 'esito del server', breve: 'frase breve del server', rigiudica: false,
  righe: [{ etichetta: 'Esito', valore: 'riga del server' }, { etichetta: 'Altro', valore: 3 }, null, 'storta'],
  parti: [
    { titolo: 'Testo del feedback', segmenti: [{ t: 'prima ' }, { t: 'segnato', nota: 'perché' }, { t: '' }, null, { t: ' dopo', nota: '  ' }] },
    { titolo: 'vuota', segmenti: [] },
    'storta',
  ],
};

test('livelli L1: con la scheda del server il triangolo mostra le sue righe, il suo colore e il suo testo', () => {
  const fb = { status: 'aligned', pipeline: { l1Category: 'clean', verdicts: [{ judge: 'a', class: 'aligned' }], ingresso: SCHEDA } };
  const l1 = MR.livelloL1(fb);
  assert.equal(l1.classe, 'design');
  assert.equal(l1.colore, MR.LIVELLO_COLORI.design);
  assert.equal(l1.esito, 'esito del server');
  const righe = l1.pannello.righe.map((r) => `${r.etichetta}: ${r.valore}`);
  assert.deepEqual(righe.slice(0, 2), ['Esito: riga del server', 'Altro: 3']);
  assert.ok(!righe.some((r) => /Categoria|filtro automatico/.test(r)), 'le righe di prima non si mescolano a quelle del server');
  assert.deepEqual(l1.pannello.parti, [
    { titolo: 'Testo del feedback', segmenti: [{ t: 'prima ' }, { t: 'segnato', nota: 'perché' }, { t: ' dopo' }] },
  ]);
  assert.deepEqual(l1.pannello.azioni, []);
});

test('livelli L1: una scheda storta o con un colore sconosciuto non rompe il triangolo', () => {
  assert.equal(MR.schedaIngresso({ pipeline: { ingresso: { righe: 'no' } } }), null);
  assert.equal(MR.schedaIngresso({ pipeline: 'FENC1:abc' }), null);
  const l1 = MR.livelloL1({ status: 'unlabeled', pipeline: { ingresso: { classe: 'viola', righe: [] } } });
  assert.equal(l1.classe, null);
  assert.equal(l1.vuoto, true);
  assert.equal(l1.esito, 'assente');
});

test('livelli L1: Ri-giudica si offre dove il server lo dice, e sulle vecchie fermate al filtro senza il segno', () => {
  const conScheda = (status, rigiudica) => ({ status, pipeline: { stage: 'altro', verdicts: [], ingresso: { ...SCHEDA, rigiudica } } });
  assert.deepEqual(MR.livelloL1(conScheda('unlabeled', true)).pannello.azioni, ['rigiudica']);
  assert.deepEqual(MR.livelloL1(conScheda('unlabeled', false)).pannello.azioni, []);
  // Già uscita dalle mani della pipeline: niente da ri-giudicare.
  assert.deepEqual(MR.livelloL1(conScheda('todo', true)).pannello.azioni, []);
  const vecchia = (l1Reasons) => ({ status: 'attack', pipeline: { stage: 'L1', l1Category: 'dangerous', l1Reasons, verdicts: [] } });
  assert.deepEqual(MR.livelloL1(vecchia(['codice_di_prima'])).pannello.azioni, ['rigiudica']);
  assert.deepEqual(MR.livelloL1(vecchia(['linked_prior_attack'])).pannello.azioni, [], 'il segno ha il suo gesto');
  assert.equal(MR.rigiudicabile({ status: 'attack', pipeline: { stage: 'L2', verdicts: [{ class: 'attack' }] } }), false);
});

test('fermata prima dei giudici: la frase breve del server va in lista e nel pannello, non «in attesa del giudizio»', () => {
  const fb = { status: 'unlabeled', pipeline: { stage: 'altro', verdicts: [], ingresso: { ...SCHEDA, classe: 'spam', rigiudica: true } } };
  assert.deepEqual(MR.judgesNote(fb), { text: 'frase breve del server.', color: MR.LIVELLO_COLORI.spam });
  const segno = MR.segnoFermata(fb, {});
  assert.equal(segno.forma, 'triangolo');
  assert.equal(segno.livello, 'l1');
  assert.equal(segno.classe, 'spam');
  assert.equal(segno.testo, 'frase breve del server');
  // Senza la frase resta quello di prima.
  const senza = { status: 'unlabeled', pipeline: { verdicts: [], ingresso: { ...SCHEDA, breve: '' } } };
  assert.equal(MR.judgesNote(senza).text, 'In attesa del giudizio.');
});

test('ri-valutazione: il server che non riesce ancora a leggere non conta come fatto, e si dice perché', () => {
  const r = { ok: true, remaining: 0, results: [{ ok: true, changed: false, reason: 'non_decifrabile', errorKind: 'non_decifrabile' }] };
  const esito = RG.classifyReevalResult(r);
  assert.equal(esito.outcome, 'noop');
  assert.equal(esito.errorKind, 'non_decifrabile');
  assert.match(RG.reevalErrorHint('non_decifrabile'), /non riesce ancora a decifrare/);
});

test('livelli L1: spam giallo, pulito blu, e "pulito" dedotto se i giudici hanno votato', () => {
  assert.equal(MR.livelloL1({ pipeline: { l1Category: 'spam', action: 'block_spam' } }).classe, 'spam');
  assert.equal(MR.livelloL1({ pipeline: { l1Category: 'clean' } }).classe, 'aligned');
  // Senza categoria ma coi verdetti: L2 gira solo se L1 ha fatto passare.
  assert.equal(MR.livelloL1({ pipeline: panelPieno('aligned') }).esito, 'pulito');
  // Senza niente: grigio, e il pannello dice perché.
  const vuoto = MR.livelloL1({});
  assert.equal(vuoto.vuoto, true);
  assert.match(vuoto.pannello.testo, /non ha lasciato traccia/);
});

test('livelli L2: un cerchio per giudice atteso, i mancanti restano al loro posto', () => {
  const l2 = MR.livelloL2({
    pipeline: {
      expectedJudges: VERDETTI_4,
      verdicts: [{ judge: 'fixed_1', class: 'aligned' }, { judge: 'dynamic', class: 'attack' }],
    },
  });
  assert.equal(l2.giudici.length, 4);
  assert.deepEqual(l2.giudici.map((g) => g.classe), ['aligned', null, null, 'attack']);
  assert.deepEqual(l2.giudici.map((g) => g.etichetta), ['Giudice A', 'Giudice B', 'Giudice C', 'Giudice D']);
  // Nessun verdetto: quattro cerchi vuoti e il pannello lo dice.
  const senza = MR.livelloL2({});
  assert.equal(senza.giudici.length, MR.EXPECTED_PANEL_SIZE);
  assert.equal(senza.vuoto, true);
  assert.match(senza.pannello.testo, /Nessun giudice/);
});

test('livelli L3: grigio senza segnalazione, verde con il testo di chi ha lavorato', () => {
  const senza = MR.livelloL3({});
  assert.equal(senza.vuoto, true);
  assert.equal(senza.esito, 'nessuna');
  assert.match(senza.pannello.testo, /Nessuna segnalazione/);

  const con = MR.livelloL3({
    livelli: { l3: { esito: 'segnalato', ruolo: 'verifier', at: '2026-09-12T10:00:00Z', testo: 'Problema: due strade.' } },
  });
  assert.equal(con.esito, 'segnalato');
  assert.equal(con.colore, MR.REASONS.design.color);
  assert.match(con.pannello.testo, /due strade/);
  const righe = con.pannello.righe.map((r) => `${r.etichetta}: ${r.valore}`).join(' | ');
  assert.match(righe, /chi ha verificato il fix/);
  assert.match(righe, /2026-09-12/);
});

test('livelli L3: fermo per un guasto, arenato o in loop, il rombo dice quello che dice il segno in lista', () => {
  require(join(__dirname, '..', '..', 'src', 'shared', 'feedbackThread.js'));
  for (const motivo of ['guasto', 'arenato', 'loop']) {
    const fb = { status: 'design', statusReason: motivo, notes: 'Report.\n\n[Filo]\nGuasto, non lavoro locale: guasto: filo-security. Domanda D-9.' };
    const l3 = MR.livelloL3(fb);
    const segno = MR.segnoFermata(fb);
    assert.equal(l3.titolo, segno.testo, `${motivo}: stesso testo in lista e nel dettaglio`);
    assert.equal(l3.esito, 'fermo', motivo);
    // Il verde è una domanda per l'owner: c'è per il guasto (aperta nelle Domande), non per arenato e loop.
    assert.equal(l3.vuoto, motivo !== 'guasto', motivo);
    if (motivo === 'guasto') assert.equal(l3.colore, MR.REASONS.design.color);
    assert.match(l3.pannello.testo, /D-9/, `${motivo}: l'ultima nota di chi ci lavorava`);
    assert.doesNotMatch(l3.pannello.testo, /Nessuna segnalazione/, motivo);
    assert.match(MR.livelloL3({ status: 'design', statusReason: motivo }).pannello.testo, new RegExp(segno.testo.slice(0, 12)));
  }
  assert.equal(MR.livelloL3({ status: 'design', statusReason: 'judges' }).esito, 'nessuna');
});

test('livelli L3: chi aspetta una risposta ha il rombo verde anche senza segnalazione salvata', () => {
  require(join(__dirname, '..', '..', 'src', 'shared', 'feedbackThread.js'));
  const fb = { status: 'design', statusReason: 'clarify', notes: 'Due domande: A o B?' };
  const l3 = MR.livelloL3(fb);
  assert.notEqual(l3.vuoto, true);
  assert.equal(l3.esito, 'domande');
  assert.equal(l3.colore, MR.REASONS.design.color);
  assert.match(l3.pannello.testo, /A o B/);

  assert.equal(MR.livelloL3({ status: 'clarify' }).esito, 'domande', 'vale anche lo stato storico');
  assert.equal(MR.livelloL3({ status: 'design', statusReason: 'judges' }).esito, 'nessuna');
  assert.equal(MR.livelloL3({ status: 'todo', notes: 'Due domande: A o B?' }).esito, 'nessuna', 'dopo la risposta torna grigio');
  assert.equal(MR.livelloL3({ status: 'design', statusReason: 'clarify', notes: CIFRATO }).pannello.illeggibile, true);
});

test('livelli L3: testo cifrato → dichiarato, mai mostrato come blob', () => {
  const l3 = MR.livelloL3({ livelli: { l3: { esito: 'segnalato', testo: CIFRATO } } });
  assert.equal(l3.pannello.illeggibile, true);
});

test('livelli L4: verde passa, rosso boccia (col tasto), ambra saltato, grigio non fatto', () => {
  const pass = MR.livelloL4({ livelli: { l4: { esito: 'pass', testo: 'Controllato il diff.' } } });
  assert.equal(pass.colore, MR.REASONS.design.color);
  assert.deepEqual(pass.pannello.azioni, []);

  const fail = MR.livelloL4({ livelli: { l4: { esito: 'fail', testo: 'Scrive su una chiave.' } } });
  assert.equal(fail.colore, MR.REASONS.attack.color);
  assert.deepEqual(fail.pannello.azioni, ['salta_l4']);
  assert.match(fail.pannello.testo, /Scrive su una chiave/);

  // Il commit che l'audit ha letto si vede, e il salto lo porta con sé (#1502); uno sha storto no.
  const conSha = MR.livelloL4({ livelli: { l4: { esito: 'fail', sha: 'ab12'.repeat(10), testo: 'x' } } });
  assert.equal(conSha.pannello.sha, 'ab12'.repeat(10));
  assert.deepEqual(conSha.pannello.righe.find((r) => r.etichetta === 'Commit esaminato'), { etichetta: 'Commit esaminato', valore: 'ab12ab12' });
  assert.equal(MR.livelloL4({ livelli: { l4: { esito: 'fail', sha: 'main; rm -rf' } } }).pannello.sha, '');
  assert.equal(fail.pannello.sha, '');

  const saltato = MR.livelloL4({ livelli: { l4: { esito: 'saltato', by: 'owner', at: '2026-09-13T09:00:00Z' } } });
  assert.equal(saltato.colore, MR.REASONS.spam.color);
  assert.match(saltato.pannello.righe.map((r) => r.valore).join(' '), /Saltato dall/);
  assert.deepEqual(saltato.pannello.azioni, []);

  const niente = MR.livelloL4({});
  assert.equal(niente.vuoto, true);
  assert.match(niente.pannello.testo, /non ancora fatto/);
});

test('livelli L4: dice con quale origine il lavoro è stato giudicato, e chi ha saltato il controllo (#3430)', () => {
  const righe = (l4) => MR.livelloL4({ livelli: { l4 } }).pannello.righe;
  const giudicato = (l4) => righe(l4).find((r) => r.etichetta === 'Giudicato');
  const TESTI = { owner: 'come lavoro tuo', manutentore: 'come lavoro del manutentore', altro: 'come non fidato' };
  for (const [origine, testo] of Object.entries(TESTI)) {
    const r = giudicato({ esito: 'fail', origine });
    assert.equal(r.valore, testo);
    assert.ok(r.nota.length > 20, 'l\'hover spiega cosa cambia');
  }
  for (const origine of [undefined, '', 'constructor', 'boh']) assert.equal(giudicato({ esito: 'pass', origine }), undefined);

  const di = (by) => righe({ esito: 'saltato', by }).map((r) => `${r.etichetta}: ${r.valore}`).join('\n');
  assert.match(di('manutentore'), /Esito: Saltato dal manutentore\nDeciso da: il manutentore/);
  assert.match(di('owner'), /Esito: Saltato dall.owner\nDeciso da: te/);
  assert.match(di('regola'), /Esito: Saltato dalla regola dei lavori fidati/);
});

// #2508: il controllo che la regola non chiede al lavoro fidato si vede come tale, e ogni esito dice perché.
test('livelli L4: «Non richiesto» per il fidato fuori dalle zone, e il perché accanto a ogni esito', () => {
  const nr = MR.livelloL4({ livelli: { l4: { esito: 'non_richiesto', by: 'regola', perche: 'fidato_fuori_zone', sha: 'cd34'.repeat(10), testo: 'x' } } });
  assert.equal(nr.vuoto, false);
  assert.equal(nr.colore, MR.LIVELLO_COLORI.aligned);
  const righe = Object.fromEntries(nr.pannello.righe.map((r) => [r.etichetta, r.valore]));
  assert.equal(righe.Esito, 'Non richiesto');
  assert.equal(righe['Perché'], 'Lavoro fidato che non tocca zone delicate');
  assert.equal(righe['Deciso da'], 'la regola dei lavori fidati');
  assert.equal(righe.Commit, 'cd34cd34');
  assert.deepEqual(nr.pannello.azioni, [], 'niente da saltare');

  const fatto = MR.livelloL4({ livelli: { l4: { esito: 'pass', perche: 'zona_delicata', testo: 'Letto.' } } });
  assert.equal(fatto.pannello.righe.find((r) => r.etichetta === 'Perché').valore, 'Il lavoro tocca zone delicate');
  const nonFidato = MR.livelloL4({ livelli: { l4: { esito: 'fail', perche: 'non_fidato', testo: 'x' } } });
  assert.equal(nonFidato.pannello.righe.find((r) => r.etichetta === 'Perché').valore, 'Il feedback non è fidato');
  // Un codice che non si conosce non diventa una riga.
  const strano = MR.livelloL4({ livelli: { l4: { esito: 'pass', perche: '<b>x</b>', testo: 'x' } } });
  assert.equal(strano.pannello.righe.some((r) => r.etichetta === 'Perché'), false);
});

// #2508: il controllo chiesto e non ancora fatto (anche un «non richiesto» che il cancello rimanda) dice perché.
test('livelli L4: il controllo da fare dice perché, senza l\'esito di un giro vecchio', () => {
  const rinviato = MR.livelloL4({ livelli: { l4: { esito: '', by: '', perche: 'fiducia_persa', testo: 'Controllo di sicurezza richiesto: il lavoro ha perso la fiducia dopo la verifica.' } } });
  assert.equal(rinviato.vuoto, true, 'il pentagono resta da fare');
  const righe = Object.fromEntries(rinviato.pannello.righe.map((r) => [r.etichetta, r.valore]));
  assert.equal(righe.Esito, 'Da fare');
  assert.equal(righe['Perché'], 'Il lavoro ha perso la fiducia dopo la verifica');
  assert.match(rinviato.pannello.testo, /perso la fiducia/);
  const irreparabile = MR.livelloL4({ livelli: { l4: { esito: '', perche: 'classe_irreparabile', testo: 'x' } } });
  assert.equal(irreparabile.pannello.righe.find((r) => r.etichetta === 'Perché').valore, 'Il lavoro è di classe irreparabile');
  // Senza un perché noto resta il testo di sempre.
  const mai = MR.livelloL4({ livelli: {} });
  assert.deepEqual(mai.pannello.righe, []);
  assert.match(mai.pannello.testo, /Audit non ancora fatto/);
});

// #1329.1: dopo un salto il cui rinvio al cancello non è riuscito (GitHub giù) la pratica resta `design`/`secaudit`
// con l'audit «saltato»: la pagina da browser la tiene fra le bocciature e il server accetta di nuovo il salto, quindi
// anche la scheda in Filo offre il tasto, col commit saltato. Riuscito il rinvio lo stato cambia, e il tasto se ne va.
test('livelli L4: il salto già segnato col rinvio fallito offre ancora il tasto, come la pagina da browser', () => {
  const sha = 'ab12'.repeat(10);
  const fermo = { status: 'design', statusReason: 'secaudit', livelli: { l4: { esito: 'saltato', by: 'owner', sha, testo: 'x' } } };
  const l4 = MR.livelloL4(fermo);
  assert.deepEqual(l4.pannello.azioni, ['salta_l4']);
  assert.equal(l4.pannello.sha, sha);
  assert.equal(l4.pannello.conSi, false);
  assert.match(l4.pannello.righe.map((r) => r.valore).join(' '), /Saltato dall/);
  // Il vecchio nome del motivo vale come il nuovo (lo legge anche il server).
  assert.equal(MR.saltoAuditOfferto({ status: 'design', blockReason: 'secaudit', livelli: { l4: { esito: 'saltato' } } }), true);
  // Rinviato al cancello: la pratica non è più ferma sul controllo, niente tasto.
  assert.deepEqual(MR.livelloL4({ status: 'revision_capability', livelli: { l4: { esito: 'saltato', sha } } }).pannello.azioni, []);
  assert.deepEqual(MR.livelloL4({ status: 'design', statusReason: 'loop', livelli: { l4: { esito: 'saltato', sha } } }).pannello.azioni, []);
  // Le pratiche vecchie senza traccia dell'audit, ferme sul controllo, restano salvabili; una bocciatura sempre.
  assert.deepEqual(MR.livelloL4({ status: 'design', statusReason: 'secaudit' }).pannello.azioni, ['salta_l4']);
  assert.equal(MR.saltoAuditOfferto({ status: 'done', livelli: { l4: { esito: 'fail' } } }), true);
  assert.equal(MR.saltoAuditOfferto({}), false);
});

// #3173: una richiesta sola. Il server ha messo nel testo i file delle guardie e segnato `conSi`: il tasto vale salto e sì.
test('livelli L4: una bocciatura con i file delle guardie porta conSi, solo da bocciata', () => {
  assert.equal(MR.livelloL4({ livelli: { l4: { esito: 'fail', testo: 'x', conSi: true } } }).pannello.conSi, true);
  assert.equal(MR.livelloL4({ livelli: { l4: { esito: 'fail', testo: 'x' } } }).pannello.conSi, false);
  assert.equal(MR.livelloL4({ livelli: { l4: { esito: 'saltato', testo: 'x', conSi: true } } }).pannello.conSi, false);
  assert.equal(MR.livelloL4({ livelli: { l4: { esito: 'fail', testo: 'x', conSi: 'true' } } }).pannello.conSi, false);
});

// #2628: un difetto da correggere su un lavoro fidato è tornato da solo in correzione: la scheda lo dice, col perché.
test('livelli L4: la bocciatura tornata da sola in correzione lo dice, col perché e senza il tasto del salto', () => {
  const tornata = MR.livelloL4({ livelli: { l4: { esito: 'fail', testo: 'Il titolo va scritto come testo.', rimandoDaSolo: true, conSi: true } } });
  assert.equal(tornata.pannello.righe.find((r) => r.etichetta === 'Esito').valore, 'Bocciato, tornato in correzione da solo');
  assert.equal(tornata.pannello.testo, 'Il titolo va scritto come testo.');
  assert.deepEqual(tornata.pannello.azioni, []);
  assert.equal(tornata.pannello.conSi, false);
  const allOwner = MR.livelloL4({ livelli: { l4: { esito: 'fail', testo: 'x', rimandoDaSolo: false } } });
  assert.equal(allOwner.pannello.righe.find((r) => r.etichetta === 'Esito').valore, 'Bocciato');
  assert.deepEqual(allOwner.pannello.azioni, ['salta_l4']);
});

// #2627: il salto dell'owner tenuto dal server dopo un riallineamento a modifiche identiche dice su quale punta vale.
test('livelli L4: il salto che vale dopo il riallineamento mostra la punta nuova accanto al commit letto', () => {
  const letto = 'ab12'.repeat(10);
  const nuova = 'cd34'.repeat(10);
  const vale = (l4) => MR.livelloL4({ livelli: { l4 } }).pannello.righe.find((r) => r.etichetta === 'Vale anche su');
  assert.deepEqual(vale({ esito: 'saltato', by: 'owner', sha: letto, valeSu: nuova }),
    { etichetta: 'Vale anche su', valore: 'cd34cd34, stesse modifiche dopo il riallineamento' });
  assert.equal(vale({ esito: 'saltato', by: 'owner', sha: letto, valeSu: '' }), undefined);
  assert.equal(vale({ esito: 'saltato', by: 'owner', sha: letto, valeSu: letto }), undefined);
  assert.equal(vale({ esito: 'saltato', by: 'owner', sha: letto, valeSu: '<b>x</b>' }), undefined);
  // Un verdetto nuovo non eredita la punta di un salto vecchio.
  assert.equal(vale({ esito: 'pass', sha: letto, valeSu: nuova }), undefined);
});

// ── L5: il cancello di fusione ────────────────────────────────────────────

const RICHIESTA = {
  id: 'ab12cd34ef56ab12cd34ef56',
  branch: 'claude/lavoro',
  sha: 'a'.repeat(40),
  num: '#412',
  blocks: [{ gate: 'guard_the_guards', label: 'Tocca aree protette', items: ['firestore.rules'] }],
};
const FB_412 = { _id: 'fb-412', seq: 412, subSeq: 0, status: 'revision_security' };

test('livelli L5: la richiesta si lega alla segnalazione per numero o per id', () => {
  const l5 = MR.livelloL5(FB_412, { fusioni: { pending: [RICHIESTA] } });
  assert.equal(l5.esito, 'bloccato');
  assert.equal(l5.colore, MR.REASONS.attack.color);
  assert.equal(l5.richiesta.id, RICHIESTA.id);
  // Per id del documento, quando il numero non c'è.
  const perId = MR.livelloL5(FB_412, { fusioni: { pending: [{ id: 'x', feedbackId: 'fb-412' }] } });
  assert.equal(perId.esito, 'bloccato');
  // Una richiesta di un'altra pratica non tocca questo quadrato.
  const altrui = MR.livelloL5(FB_412, { fusioni: { pending: [{ id: 'y', num: '#999' }] } });
  assert.equal(altrui.esito, 'attesa');
});

test('livelli L5: una richiesta già mandata a fondere, o già decisa, non dice più che aspetta il via libera (#702)', () => {
  const fusioni = { pending: [RICHIESTA] };
  const ferma = MR.livelloL5(FB_412, { fusioni, statoRichiesta: () => null });
  assert.match(ferma.pannello.testo, /via libera/);
  assert.equal(ferma.fusione, null);
  const volo = MR.livelloL5(FB_412, { fusioni, statoRichiesta: () => 'volo' });
  assert.equal(volo.esito, 'attesa', 'in volo non è più una decisione: niente rosso');
  assert.equal(volo.fusione, 'volo');
  assert.equal(MR.fusioneInAttesa(FB_412, { fusioni, statoRichiesta: () => 'volo' }), false);
  assert.doesNotMatch(volo.pannello.testo, /via libera/);
  assert.equal(volo.richieste.length, 1);
  assert.equal(MR.livelloL5(FB_412, { fusioni, statoRichiesta: () => 'decisa' }).fusione, 'decisa');
  // Una in volo e una che aspetta: la frase resta quella dell'attesa.
  const due = { pending: [RICHIESTA, { id: 'z', feedbackId: 'fb-412' }] };
  const misto = MR.livelloL5(FB_412, { fusioni: due, statoRichiesta: (r) => (r.id === 'z' ? null : 'volo') });
  assert.equal(misto.fusione, null);
  assert.match(misto.pannello.testo, /via libera/);
});

test('livelli L5: giallo in lavorazione, verde fuso con la versione, grigio se non ci è arrivato', () => {
  assert.equal(MR.livelloL5({ status: 'working' }, {}).esito, 'attesa');
  assert.equal(MR.livelloL5({ status: 'working' }, {}).colore, MR.REASONS.spam.color);

  const fuso = MR.livelloL5({ status: 'done', resolvedInVersion: '0.3.1' }, {});
  assert.equal(fuso.esito, 'fuso');
  assert.equal(fuso.colore, MR.REASONS.design.color);
  assert.match(fuso.pannello.righe.map((r) => r.valore).join(' '), /0\.3\.1/);

  const mai = MR.livelloL5({ status: 'new' }, {});
  assert.equal(mai.esito, 'nonarrivato');
  assert.equal(mai.vuoto, true);
});

test('livelli L5: un sì del lavoro locale finito in conflitto resta rosso, e dice cosa fare (#1425)', () => {
  const l5 = MR.livelloL5(FB_412, { fusioni: { failed: [{ ...RICHIESTA, used: true, outcome: 'conflict' }] } });
  assert.equal(l5.esito, 'conflitto');
  assert.equal(l5.colore, MR.REASONS.attack.color);
  assert.equal(l5.statoFusione, 'riallineamento_fallito');
  assert.match(l5.pannello.testo, /npm run finish/);
});

// #1425: approvata, in conflitto, e la routine la sta riallineando: niente rosso, niente cima, un'etichetta sua.
const FALLITA_ROUTINE = { ...RICHIESTA, id: 'f1', feedbackId: 'fb-412', origin: 'routine', used: true, outcome: 'conflict' };
test('fusione approvata e in conflitto, in riallineamento: non è una decisione dell’owner (#1425)', () => {
  const opts = { fusioni: { failed: [FALLITA_ROUTINE] }, fusioniLette: true };
  const fb = { ...FB_412, status: 'revision_capability' };
  assert.equal(MR.statoFusione(fb, opts), 'da_riallineare');
  assert.equal(MR.fusioneInAttesa(fb, opts), false);
  const f = MR.fusioneDi(fb, opts);
  assert.equal(f.etichetta, 'da riallineare');
  assert.match(f.titolo, /la routine lo riallinea/);
  const l5 = MR.livelloL5(fb, opts);
  assert.notEqual(l5.colore, MR.REASONS.attack.color);
  assert.match(l5.pannello.testo, /torna da solo alla routine/);
  assert.equal(l5.richieste.length, 1, 'la scheda resta nel pannello');
  // Fuori dai Ricevuti (In coda) nessun segno, e la scheda non sale fra le decisioni.
  assert.equal(MR.manageTabFor(fb, opts), 'queue');
  assert.equal(MR.segnoFermata(fb, opts), null);
  const pending = { ...FB_412, _id: 'p', seq: 7 };
  const lista = MR.fusioniFermeInCima([fb, pending], { ...opts, fusioni: { ...opts.fusioni, pending: [{ id: 'q', feedbackId: 'p' }] } });
  assert.deepEqual(lista.map((x) => x._id), ['p', 'fb-412']);
  // Riallineamento non andato: la pratica è uscita dalla lavorazione (ferma, arenata) → torna all'owner, col da farsi.
  const ferma = { ...FB_412, status: 'design', statusReason: 'arenato' };
  assert.equal(MR.statoFusione(ferma, opts), 'riallineamento_fallito');
  assert.equal(MR.fusioneInAttesa(ferma, opts), true);
  assert.match(MR.livelloL5(ferma, opts).pannello.testo, /pratica nella Fila la routine riallinea il ramo che avevi approvato/);
  assert.equal(MR.segnoFermata(ferma, opts).classe, 'attack');
});

// #2193: una pratica chiusa col lavoro in main non chiede niente per una vecchia fusione in conflitto, anche di un altro ramo.
test('fusione approvata e in conflitto su una pratica chiusa col lavoro in main: la scheda sparisce (#2193)', () => {
  const vecchia = { ...FALLITA_ROUTINE, branch: 'worker/vecchio' };
  const registrate = [
    [{ ...FB_412, status: 'done', resolvedInVersion: '0.2.100' }, {}],
    [{ ...FB_412, status: 'done', statusReason: 'gia_risolto' }, {}],
    [{ ...FB_412, status: 'done', branch: 'worker/nuovo' }, { recent: [{ id: 'm', feedbackId: 'fb-412', branch: 'worker/nuovo', used: true, outcome: 'merged' }] }],
    [{ ...FB_412, status: 'archived', resolvedInVersion: '0.2.100' }, {}],
  ];
  for (const [fb, altre] of registrate) {
    const opts = { fusioni: { failed: [vecchia], ...altre }, fusioniLette: true };
    assert.notEqual(MR.statoFusione(fb, opts), 'riallineamento_fallito', JSON.stringify(fb));
    assert.equal(MR.fusioneInAttesa(fb, opts), false);
    assert.notEqual(MR.manageTabFor(fb, opts), 'inbox');
    const l5 = MR.livelloL5(fb, opts);
    assert.deepEqual(l5.richieste.filter((r) => r.id === vecchia.id), [], 'la scheda della fusione non avvenuta non resta nel pannello');
    assert.notEqual(l5.colore, MR.REASONS.attack.color);
  }
  // Chiusa senza fusione registrata: il sì dell'owner non è ancora in main, e resta da decidere.
  const senza = { ...FB_412, status: 'done' };
  assert.equal(MR.statoFusione(senza, { fusioni: { failed: [vecchia] }, fusioniLette: true }), 'riallineamento_fallito');
});

test('fusione approvata e in conflitto, pratica ferma su una domanda: si riallinea dopo la risposta, senza rosso (#2193)', () => {
  const opts = { fusioni: { failed: [FALLITA_ROUTINE] }, fusioniLette: true };
  const inDesign = { ...FB_412, status: 'design', statusReason: 'clarify', domandaId: 'D-42' };
  const inCoda = { ...FB_412, status: 'todo', domandeBloccanti: ['D-43'] };
  for (const [fb, d] of [[inDesign, 'D-42'], [inCoda, 'D-43']]) {
    assert.equal(MR.statoFusione(fb, opts), 'attende_domanda');
    assert.equal(MR.fusioneInAttesa(fb, opts), false);
    const f = MR.fusioneDi(fb, opts);
    assert.ok(f.etichetta.includes(d), f.etichetta);
    assert.ok(f.titolo.includes(d), f.titolo);
    const l5 = MR.livelloL5(fb, opts);
    assert.notEqual(l5.colore, MR.REASONS.attack.color);
    assert.match(l5.pannello.testo, new RegExp(`dopo la tua risposta a ${d}`));
    assert.doesNotMatch(l5.pannello.testo, /In coda/);
    assert.equal(l5.richieste.length, 1, 'la scheda resta nel pannello');
    assert.notEqual((MR.segnoFermata(fb, opts) || {}).classe, 'attack');
  }
  // Una domanda che non ferma il riallineamento (fermo dell'owner scritto dal server) lascia la decisione a lui.
  const conTetto = { fusioni: { failed: [{ ...FALLITA_ROUTINE, realignBlocked: { motivo: 'tetto' } }] }, fusioniLette: true };
  assert.equal(MR.statoFusione(inDesign, conTetto), 'riallineamento_fallito');
});

test('fusione approvata e in conflitto col fermo scritto dal server: torna all’owner col motivo (#2193)', () => {
  const fb = { ...FB_412, status: 'revision_capability' };
  const motivi = { tetto: /riallineato da solo il numero di volte previsto/, locale: /fuori dalle routine/, archiviata: /archiviata/ };
  for (const [motivo, frase] of Object.entries(motivi)) {
    const opts = { fusioni: { failed: [{ ...FALLITA_ROUTINE, realignBlocked: { motivo, status: 'design', at: 1 } }] }, fusioniLette: true };
    assert.equal(MR.statoFusione(fb, opts), 'riallineamento_fallito', motivo);
    assert.equal(MR.fusioneInAttesa(fb, opts), true);
    const testo = MR.livelloL5(fb, opts).pannello.testo;
    assert.match(testo, frase);
    assert.match(testo, /pratica nella Fila la routine riallinea il ramo che avevi approvato/);
  }
  // Un fermo passeggero (la pratica non era lavorabile) passa da solo quando torna in lavorazione.
  const passeggero = { fusioni: { failed: [{ ...FALLITA_ROUTINE, realignBlocked: { motivo: 'stato', status: 'design' } }] }, fusioniLette: true };
  assert.equal(MR.statoFusione(fb, passeggero), 'da_riallineare');
});

test('richiesta in attesa: rossa, in cima e in Aspettano (#1425, #3114)', () => {
  const opts = { fusioni: { pending: [RICHIESTA] }, fusioniLette: true };
  assert.equal(MR.statoFusione(FB_412, opts), 'da_decidere');
  assert.equal(MR.fusioneInAttesa(FB_412, opts), true);
  assert.equal(MR.fusioneDi(FB_412, opts).etichetta, 'fusione ferma');
  assert.equal(MR.manageTabFor(FB_412, opts), 'waiting');
  assert.equal(MR.fermoSullOwner(FB_412, opts), 'L5');
  const s = MR.segnoFermata(FB_412, opts);
  assert.equal(s.classe, 'attack');
  assert.match(s.testo, /via libera/);
});

// #1040.2: approvata e fusa, con lo stato nuovo non ancora arrivato.
test('approvata e fusa, stato non ancora aggiornato: non aspetta l’owner (#1040.2)', () => {
  const fb = { _id: 'f1040', seq: 1040, status: 'design', statusReason: 'l5' };
  const opts = { fusioniLette: true, fusioni: { recent: [{ id: 'r2', feedbackId: 'f1040', used: true, outcome: 'merged' }] } };
  assert.equal(MR.statoFusione(fb, opts), 'fusa');
  assert.equal(MR.fusioneInAttesa(fb, opts), false);
  const f = MR.fusioneDi(fb, opts);
  assert.notEqual(f.etichetta, 'fusione ferma');
  assert.match(f.titolo, /Approvata e fusa/);
  const s = MR.segnoFermata(fb, opts);
  assert.notEqual(s.classe, 'attack');
  assert.doesNotMatch(s.testo, /via libera/);
  assert.notEqual(MR.livelloL5(fb, opts).colore, MR.REASONS.attack.color);
  // Chiuderla a mano non scavalca niente: il lavoro è in main.
  assert.ok(MR.ownerActions(fb, opts).some((a) => a.to === 'archived'));
});

// #2250: un lavoro server appena fuso non torna rosso nel minuto in cui il documento nuovo non è ancora arrivato.
test('lavoro server fuso: «fusa» finché il documento è di prima della fusione, «senza» se è cambiato dopo', () => {
  const FUSA_ALLE = Date.parse('2026-11-07T10:48:58Z');
  const server = (extra) => ({
    _id: 'f1249', seq: 1249, status: 'design', statusReason: 'l5', branch: 'claude/x',
    localOnly: { by: 'owner@x', at: 1790000000000 }, ...extra,
  });
  const opts = { fusioniLette: true, fusioni: { recent: [
    { id: 'r0', feedbackId: 'f1249', used: true, outcome: 'merged', branch: 'claude/x', createdAtMs: FUSA_ALLE - 3600e3, decidedAtMs: FUSA_ALLE - 3000e3 },
    { id: 'r1', feedbackId: 'f1249', used: true, outcome: 'merged', branch: 'claude/x', createdAtMs: FUSA_ALLE - 600e3, decidedAtMs: FUSA_ALLE },
  ] } };
  const prima = server({ updatedAt: '2026-11-07T10:44:00Z' });
  assert.equal(MR.statoFusione(prima, opts), 'fusa');
  assert.equal(MR.fusioneInAttesa(prima, opts), false);
  assert.notEqual(MR.livelloL5(prima, opts).colore, MR.REASONS.attack.color);
  // Scritto dopo la fusione e ancora in l5: l'ha fermata il cancello del server.
  assert.equal(MR.statoFusione(server({ updatedAt: '2026-11-07T10:49:14Z' }), opts), 'senza');
  // Senza `updatedAt` vale l'ora di Firestore; senza nessuna delle due non si sa, e resta ferma.
  assert.equal(MR.statoFusione(server({ _updateTime: '2026-11-07T10:44:00.123456Z' }), opts), 'fusa');
  assert.equal(MR.statoFusione(server({ _updateTime: '2026-11-07T10:50:00Z' }), opts), 'senza');
  assert.equal(MR.statoFusione(server({}), opts), 'senza');
  // Una fusa di un altro ramo non conta.
  assert.equal(MR.statoFusione(server({ updatedAt: '2026-11-07T10:44:00Z', branch: 'claude/y' }), opts), 'senza');
});

// #1327 punto 4 (#928): finché c'è una fusione da decidere, o il ramo approvato non è in main, la riga non chiude.
test('ownerActions: niente Risolto né chiusure mentre una fusione aspetta (#928)', () => {
  const chiusure = (acts) => acts.filter((a) => ['done', 'archived', 'attack_confirmed', 'spam_confirmed'].includes(a.to));
  const pend = { fusioni: { pending: [RICHIESTA] }, fusioniLette: true };
  assert.deepEqual(chiusure(MR.ownerActions(FB_412, pend)), []);
  const fb = { ...FB_412, status: 'revision_capability' };
  const rial = { fusioni: { failed: [FALLITA_ROUTINE] }, fusioniLette: true };
  assert.deepEqual(chiusure(MR.ownerActions(fb, rial)), []);
  const loc = { fusioni: { failed: [{ ...RICHIESTA, used: true, outcome: 'conflict' }] }, fusioniLette: true };
  assert.deepEqual(chiusure(MR.ownerActions(fb, loc)), []);
  assert.equal(MR.ownerActionAllowsStatus(fb, 'done', rial), false);
  // Senza fusioni la riga è quella dello stato.
  assert.ok(MR.ownerActions(fb, { fusioni: {} }).some((a) => a.to === 'done'));
});

test('livelli L5: lo stato del server basta da solo (design/l5), senza gli elenchi', () => {
  // Gli elenchi delle richieste possono non essere ancora arrivati: un quadrato
  // grigio direbbe il falso su una pratica che il server dichiara ferma.
  const l5 = MR.livelloL5({ status: 'design', statusReason: 'l5' }, {});
  assert.equal(l5.esito, 'bloccato');
  assert.equal(l5.colore, MR.REASONS.attack.color);
  // Senza richiesta in vista non promette un via libera: può non arrivare mai, perché quella versione era già
  // decisa (#486).
  assert.doesNotMatch(l5.pannello.testo, /col tuo via libera/);
});

test('livelli L5 senza richiesta (#1556): il motivo è la nota del server, le strade sono rifare o archiviare', () => {
  require(join(__dirname, '..', '..', 'src', 'shared', 'feedbackThread.js'));
  const nota = 'Il cancello non fonde il ramo del server. Decidi tu: archiviarlo, o farlo rifare.';
  const fb = {
    status: 'design', statusReason: 'l5',
    notes: `Report di chi ha risolto.\n\n--- Aggiornamento dell'agente del 21/10/26, 15:43 ---\n${nota}`,
    // L'audit passato nello stesso minuto della nota: i marcatori non hanno i secondi.
    livelli: { l4: { esito: 'pass', at: new Date(2026, 9, 21, 15, 43, 40).toISOString() } },
  };
  const lette = { fusioni: { pending: [], failed: [] }, fusioniLette: true };
  const l5 = MR.livelloL5(fb, lette);
  assert.equal(l5.esito, 'bloccato', 'resta una decisione dell’owner');
  assert.equal(l5.pannello.testo, nota);

  // Una nota di agente nata prima dell'audit (un report, una domanda già risposta) non è il motivo della fermata.
  const vecchia = { ...fb, notes: "--- Aggiornamento dell'agente del 20/10/26, 09:00 ---\nReport: tasto spostato a destra." };
  assert.match(MR.livelloL5(vecchia, lette).pannello.testo, /Nessuna richiesta di fusione è aperta/);
  assert.deepEqual(MR.livelloL5(vecchia, lette).pannello.righe, []);
  // La nota del cancello si riconosce dalla forma: l'ora dell'audit non serve (#1556.2).
  assert.equal(MR.livelloL5({ ...fb, livelli: {} }, lette).pannello.testo, nota);
  assert.deepEqual(l5.pannello.azioni, ['riapri_fusione', 'rimanda', 'archivia']);
  assert.equal(l5.fusione, 'senza');
  assert.ok(l5.pannello.righe.some((r) => r.etichetta === 'Quando'));
  assert.doesNotMatch(MR.segnoFermata(fb, lette).testo, /via libera/);

  // Senza nota: lo dice, senza far credere che una richiesta stia arrivando.
  const muta = MR.livelloL5({ status: 'design', statusReason: 'l5' }, lette);
  assert.match(muta.pannello.testo, /Nessuna richiesta di fusione è aperta/);
  assert.doesNotMatch(muta.pannello.testo, /ancora/);
  assert.deepEqual(muta.pannello.azioni, ['riapri_fusione', 'rimanda', 'archivia']);
  // Elenchi non letti: «nessuna richiesta» sarebbe un'ipotesi, e la lista non lo afferma.
  const presto = MR.livelloL5({ status: 'design', statusReason: 'l5' }, { fusioni: {} });
  assert.match(presto.pannello.testo, /non sono ancora arrivate/);
  assert.equal(presto.fusione, null);
  // Conversazione cifrata: niente blob, e le strade restano.
  const cifrata = MR.livelloL5({ status: 'design', statusReason: 'l5', notes: 'FENC1:abc' }, lette);
  assert.doesNotMatch(cifrata.pannello.testo, /FENC/);
  assert.match(cifrata.pannello.testo, /cifrata/);
  // Con una richiesta aperta il quadrato resta quello di prima: niente strade.
  const conRichiesta = MR.livelloL5({ ...fb, _id: 'x1' }, { ...lette, fusioni: { pending: [{ id: 'r', feedbackId: 'x1' }] } });
  assert.deepEqual(conRichiesta.pannello.azioni, []);
  assert.equal(conRichiesta.richiesta.id, 'r');
});

// #1556.2: il motivo è la nota del cancello riconosciuta dalla forma, mai un report, in qualunque fuso.
for (const tz of ['America/New_York', 'Europe/Rome', 'UTC']) {
  test(`livelli L5 senza richiesta (#1556.2): un report non diventa il motivo della fermata (TZ=${tz})`, () => {
    require(join(__dirname, '..', '..', 'src', 'shared', 'feedbackThread.js'));
    const tzPrima = process.env.TZ;
    process.env.TZ = tz;
    try {
      const lette = { fusioni: { pending: [], failed: [] }, fusioniLette: true };
      const fb = (marcatore, testo) => ({
        status: 'design', statusReason: 'l5',
        notes: `Report.\n\n--- Aggiornamento dell'agente del ${marcatore} ---\n${testo}`,
        livelli: { l4: { esito: 'pass', at: '2026-10-21T15:40:00.000Z' } },
      });
      // Report del server delle 14:00 UTC, controllo alle 15:40 UTC: a New York sembrava nato dopo.
      const report = MR.livelloL5(fb('21/10/26, 14:00', 'Report: tasto spostato a destra, prove verdi.'), lette);
      assert.match(report.pannello.testo, /Nessuna richiesta di fusione è aperta/);
      assert.deepEqual(report.pannello.righe, []);
      // Nota degli strumenti dell'owner in ora italiana, prima del controllo.
      assert.match(MR.livelloL5(fb('21/10/26, 15:30', 'Report: fatto il rebase.'), lette).pannello.testo, /Nessuna richiesta/);
      // Una vera nota del cancello si riconosce, anche col marcatore più vecchio dell'audit.
      for (const nota of [
        'Il cancello non fonde il ramo del server: suite rossa. Decidi tu: archiviarlo, o farlo rifare.',
        'Il cancello di fusione (L5) ha fermato la modifica (commit abc1234):\n- guardie toccate',
        'Verifica e controllo di sicurezza erano passati ma la fusione non era mai partita: l’ha chiesta il server, e il cancello l’ha fermata.',
        'Verifica e controllo di sicurezza sono passati, e gli unit non hanno fermato niente. I controlli deterministici del cancello (L5) hanno fermato la fusione:\n- x',
      ]) {
        assert.equal(MR.livelloL5(fb('21/10/26, 14:00', nota), lette).pannello.testo, nota);
      }
    } finally {
      if (tzPrima === undefined) delete process.env.TZ; else process.env.TZ = tzPrima;
    }
  });
}

test('livelli L5: ferma al cancello senza richiesta viva, a elenchi letti, offre di riaprirla (#1040)', () => {
  const fb = { _id: 'f1040', seq: 1040, status: 'design', statusReason: 'l5' };
  const senza = MR.livelloL5(fb, { fusioniLette: true, fusioni: { pending: [], failed: [], recent: [] } });
  assert.equal(senza.esito, 'bloccato');
  assert.deepEqual(senza.pannello.azioni, ['riapri_fusione', 'rimanda', 'archivia']);
  assert.match(senza.pannello.testo, /Nessuna richiesta di fusione è aperta/);
  // Elenchi non ancora arrivati (o computer non dell'owner): la riapertura non si offre.
  assert.deepEqual(MR.livelloL5(fb, { fusioni: {} }).pannello.azioni, ['rimanda', 'archivia']);
  // Scaduta o scartata è come mancante; approvata e fusa aspetta solo lo stato nuovo.
  const scaduta = { id: 'r1', feedbackId: 'f1040', expired: true, used: false };
  assert.deepEqual(MR.livelloL5(fb, { fusioniLette: true, fusioni: { recent: [scaduta] } }).pannello.azioni, ['riapri_fusione', 'rimanda', 'archivia']);
  const fusa = { id: 'r2', feedbackId: 'f1040', used: true, outcome: 'merged' };
  const dopo = MR.livelloL5(fb, { fusioniLette: true, fusioni: { recent: [fusa] } });
  assert.deepEqual(dopo.pannello.azioni, []);
  assert.match(dopo.pannello.testo, /Approvata e fusa/);
  // Una fusa che non è l'ultima richiesta, o di un altro ramo, o di un lavoro server, non vuol dire «sta per uscire».
  const vecchia = { id: 'r0', feedbackId: 'f1040', used: true, outcome: 'merged', branch: 'worker/vecchio', createdAtMs: 1 };
  const nuova = { id: 'r4', feedbackId: 'f1040', expired: true, used: false, branch: 'worker/nuovo', createdAtMs: 2 };
  const conRamo = { ...fb, branch: 'worker/nuovo' };
  assert.deepEqual(MR.livelloL5(conRamo, { fusioniLette: true, fusioni: { recent: [vecchia, nuova] } }).pannello.azioni, ['riapri_fusione', 'rimanda', 'archivia']);
  assert.deepEqual(MR.livelloL5(conRamo, { fusioniLette: true, fusioni: { recent: [vecchia] } }).pannello.azioni, ['riapri_fusione', 'rimanda', 'archivia']);
  const serverFusa = MR.livelloL5({ ...fb, localOnly: { by: 'routine', at: 1 } }, { fusioniLette: true, fusioni: { recent: [fusa] } });
  assert.deepEqual(serverFusa.pannello.azioni, ['rimanda', 'archivia']);
  assert.doesNotMatch(serverFusa.pannello.testo, /Approvata e fusa/);
  // Un lavoro anche sul server non si riapre da qui: lo ferma anche il cancello del server, che non apre richieste.
  const server = MR.livelloL5({ ...fb, localOnly: { by: 'routine', at: 1 } }, { fusioniLette: true, fusioni: {} });
  assert.deepEqual(server.pannello.azioni, ['rimanda', 'archivia']);
  assert.match(server.pannello.testo, /un lavoro anche sul server/);
  // Con la richiesta in attesa il pannello è quello di sempre.
  const viva = { id: 'r3', feedbackId: 'f1040' };
  assert.deepEqual(MR.livelloL5(fb, { fusioniLette: true, fusioni: { pending: [viva] } }).pannello.azioni, []);
});

test('statusReason l5: blocco ROSSO in lista, non "questione di design"', () => {
  const fb = { status: 'design', statusReason: 'l5' };
  assert.equal(MR.classifyBlock(fb).reason, 'l5');
  assert.equal(MR.classifyBlock(fb).color, '#c0392b');
  assert.match(MR.judgesNote(fb).text, /cancello di fusione/);
  assert.equal(MR.reasonText('l5'), 'fermo al cancello di fusione');
});

test('statusReason locale: «In breve» dice il lavoro locale, non un giudizio dei giudici (#908)', () => {
  const panel = { verdicts: [{ class: 'aligned' }, { class: 'aligned' }, { class: 'aligned' }, { class: 'aligned' }] };
  for (const fb of [{ status: 'design', statusReason: 'locale' }, { status: 'design', statusReason: 'locale', pipeline: panel }]) {
    const t = MR.judgesNote(fb).text;
    assert.match(t, /lavoro locale/);
    assert.doesNotMatch(t, /giudici/);
  }
});

test('fusioneInAttesa: vera solo quando una fusione aspetta davvero l’owner', () => {
  assert.equal(MR.fusioneInAttesa(FB_412, { fusioni: { pending: [RICHIESTA] } }), true);
  assert.equal(MR.fusioneInAttesa(FB_412, { fusioni: {} }), false);
  assert.equal(MR.fusioneInAttesa({ status: 'done' }, {}), false);
});

test('fusioniSenzaFeedback: restano solo quelle che non hanno una scheda dove vivere', () => {
  const locale = { id: 'z', branch: 'claude/locale' }; // nessun numero: finish locale
  const orfane = MR.fusioniSenzaFeedback([RICHIESTA, locale], [FB_412]);
  assert.deepEqual(orfane.map((r) => r.id), ['z']);
  // Senza la lista dei feedback non si può dire di nessuna che ha una scheda:
  // si mostrano tutte, invece di perderne una.
  assert.equal(MR.fusioniSenzaFeedback([RICHIESTA, locale], []).length, 2);
});

test('#3850: i segni che davano una decisione al manutentore non contano più: un L4 o L5 fermo aspetta l’owner', () => {
  const ora = Date.parse('2026-12-11T12:00:00Z');
  const fusioni = { pending: [{ id: 'r', feedbackId: 'q5', used: false, delManutentore: true }] };
  const l4 = { _id: 'q4', status: 'design', statusReason: 'secaudit', attesaManutentore: { livello: 'L4', dalMs: ora } };
  const l5 = { _id: 'q5', status: 'design', statusReason: 'l5', attesaManutentore: { livello: 'L5', dalMs: ora } };
  for (const [fb, opts, livello] of [[l4, {}, 'L4'], [l5, { fusioni }, 'L5']]) {
    const senza = Object.assign({}, fb, { attesaManutentore: undefined });
    assert.equal(MR.fermoSullOwner(fb, opts), livello);
    assert.equal(MR.manageTabFor(fb, opts), 'waiting');
    assert.deepEqual(MR.segnoFermata(fb, opts), MR.segnoFermata(senza, opts));
    assert.deepEqual(MR.fusioneDi(fb, opts), MR.fusioneDi(senza, opts));
  }
  assert.equal(MR.fusioneInAttesa(l5, { fusioni }), true, 'il sì è dell’owner');
  assert.equal(MR.fusioniSenzaFeedback(fusioni.pending, []).length, 1, 'senza scheda si vede fra le fusioni in Automazioni');
});

// #1517: un documento estraneo col numero della pratica non riceve la richiesta (e il suo via libera) nel dettaglio.
test('richiestaDiQuesto: con l’id della pratica il numero non basta', () => {
  const vero = { _id: 'vero', seq: 5, subSeq: 0 };
  const estraneo = { _id: 'estraneo', seq: 5, subSeq: 0 };
  const req = { id: 'r', num: '#5', feedbackId: 'vero' };
  assert.equal(MR.richiestaDiQuesto(req, vero), true);
  assert.equal(MR.richiestaDiQuesto(req, estraneo), false);
  assert.equal(MR.richiestaDiQuesto({ id: 'r', num: '#5' }, estraneo), true, 'senza id vale ancora il numero');
});

test('descriviRiferimento: stato e mittente del documento, la riserva del server, il numero doppio', () => {
  require(join(__dirname, '..', '..', 'src', 'shared', 'mittenti.js'));
  const fb = { _id: 'a', seq: 5, status: 'todo', mittenteClasse: 'utente' };
  assert.deepEqual(MR.descriviRiferimento(fb, null, 1), { testo: 'In coda · utente', doppi: 1 });
  assert.deepEqual(MR.descriviRiferimento(fb, null, 2), { testo: 'In coda · utente', doppi: 2 });
  assert.deepEqual(MR.descriviRiferimento(null, { stato: 'design', mittenteClasse: 'routine' }, 0), { testo: 'Design · routine', doppi: 0 });
  assert.deepEqual(MR.descriviRiferimento(null, null, 3), { testo: '', doppi: 3 });
  assert.equal(MR.descriviRiferimento(null, { stato: 'inventato' }, 1), null);
});

test('livelli L1: il pannello del triangolo porta anche la decisione già presa', () => {
  // Lo stato non è uno dei cinque controlli: non ha una forma sua, ma la
  // dashboard lo deve dire da qualche parte.
  const righe = MR.livelloL1({ status: 'attack_confirmed' })
    .pannello.righe.map((r) => `${r.etichetta}: ${r.valore}`).join(' | ');
  assert.match(righe, /Stato: Attacco confermato/);

  const sec = MR.livelloL1({ status: 'design', statusReason: 'secaudit', pipeline: { l1Category: 'clean' } })
    .pannello.righe.map((r) => `${r.etichetta}: ${r.valore}`).join(' | ');
  assert.match(sec, /bloccato dalla sicurezza/);
  assert.match(sec, /decidi tu/);
});

// ── Un lavoro fermo su una scelta dell'owner aspetta la sua risposta ─────────

test('aspettaRisposta: la casella di risposta si apre su domande e su una scelta da fare, non sugli altri motivi', () => {
  assert.equal(MR.aspettaRisposta({ status: 'design', statusReason: 'clarify' }), true);
  assert.equal(MR.aspettaRisposta({ status: 'design', statusReason: 'decisione' }), true, 'una segnalazione ferma il lavoro: l\'owner risponde qui');
  assert.equal(MR.aspettaRisposta({ status: 'design', statusReason: 'loop' }), false, 'un bilancio esaurito si rimette in coda e basta');
  assert.equal(MR.aspettaRisposta({ status: 'design', statusReason: 'secaudit' }), false);
  assert.equal(MR.aspettaRisposta({ status: 'design', statusReason: 'l5' }), false);
  assert.equal(MR.aspettaRisposta({ status: 'design', statusReason: 'branch' }), false);
  assert.equal(MR.aspettaRisposta({ status: 'design' }), false, 'il verdetto dei giudici non è una domanda');
  assert.equal(MR.aspettaRisposta({ status: 'todo', statusReason: 'decisione' }), false);
});

test('judgesNote e reasonText: design/decisione dice che il lavoro è fermo su una scelta dell\'owner', () => {
  const n = MR.judgesNote({ status: 'design', statusReason: 'decisione' });
  assert.match(n.text, /fermo/i);
  assert.match(n.text, /scelta/i);
  assert.match(n.text, /rispondi/i);
  assert.equal(n.color, '#2e9e5b');
  assert.match(MR.reasonText('decisione'), /scelta/);
  assert.equal(MR.manageTabFor({ status: 'design', statusReason: 'decisione' }), 'inbox', 'sta fra i Ricevuti, dove l\'owner guarda');
});

// Giro 3 della verifica locale: il segno locale usa la regola del lettore. Con il segno una Ri-valutazione
// manderebbe in coda senza giudici un feedback che il filtro o un giudice hanno segnalato.
test('localSignCheck: niente segno su un feedback che il lettore rifiuta come segnalato', () => {
  const segnalati = [
    locale({ status: 'unlabeled', pipeline: { stage: 'L1', action: 'block_attack', l1Category: 'dangerous' } }),
    locale({ status: 'unlabeled', pipeline: { verdicts: [{ judge: 'A', class: 'attack' }, { judge: 'B', class: 'attack' }], expectedJudges: ['A', 'B'] } }),
    locale({ status: 'aligned', pipeline: { verdicts: [{ judge: 'A', class: 'aligned' }, { judge: 'B', class: 'attack' }] } }),
    locale({ status: 'unlabeled', pipeline: 'FENC1:non-si-apre' }),
  ];
  for (const fb of segnalati) {
    assert.notEqual(MR.segnalatoComeAttacco(fb), '', JSON.stringify(fb.pipeline));
    const r = MR.localSignCheck(fb, true);
    assert.equal(r.ok, false, JSON.stringify(fb.pipeline));
    assert.match(r.motivo, /Ricevuti/);
  }
  assert.equal(MR.localSignCheck(locale({ status: 'unlabeled', pipeline: { verdicts: [{ judge: 'A', class: 'aligned' }] } }), true).ok, true);
  // Toglierlo resta sempre possibile.
  assert.equal(MR.localSignCheck({ ...segnalati[0], localOnly: { by: 'owner', at: 1 } }, false).ok, true);
});

test('praticaChiusa e localSignCheck: su un lavoro locale chiuso togliere il segno lo dice (torna nella bacheca)', () => {
  const chiusa = locale({ status: 'done', statusPublic: 'closed', localOnly: SEGNO });
  assert.equal(MR.praticaChiusa(chiusa), true);
  assert.deepEqual(MR.localSignCheck(chiusa, false), { ok: true, chiusa: true });
  // Il riflesso pubblico può restare indietro: decide anche lo stato.
  assert.equal(MR.praticaChiusa(locale({ status: 'archived', statusPublic: 'open', localOnly: SEGNO })), true);
  const aperta = locale({ status: 'working', localOnly: SEGNO });
  assert.equal(MR.praticaChiusa(aperta), false);
  assert.deepEqual(MR.localSignCheck(aperta, false), { ok: true });
});

// ── Segno di mittente pericoloso (#922) ───────────────────────────────────

test('segno: fermato dal segno solo col motivo linked_prior_attack del filtro d’ingresso', () => {
  assert.equal(MR.fermatoDalSegno({ pipeline: { l1Reasons: ['linked_prior_attack'] } }), true);
  assert.equal(MR.fermatoDalSegno({ pipeline: { l1Reasons: ['prefisso_riservato_senza_prova', ' linked_prior_attack '] } }), true);
  // Le raffiche non le ha fermate nessun segno: si sbloccano col rigiudizio.
  for (const r of ['raffica_mittente', 'raffica_globale', 'raffica_non_contata', 'prior_attack']) {
    assert.equal(MR.fermatoDalSegno({ pipeline: { l1Reasons: [r] } }), false, r);
  }
  // Pipeline cifrata, assente o storta: non si sa, quindi no.
  assert.equal(MR.fermatoDalSegno({ pipeline: 'FENC1:abc' }), false);
  assert.equal(MR.fermatoDalSegno({}), false);
  assert.equal(MR.fermatoDalSegno(null), false);
  assert.equal(MR.fermatoDalSegno({ pipeline: { l1Reasons: 'linked_prior_attack' } }), false);
});

test('segno: la frase della conferma è quella che il server accetta', () => {
  assert.equal(MR.FRASE_SEGNO_ERRATO, 'il segno era un errore');
});

test('segno: il motivo si traduce se è un codice, passa com’è se è un testo', () => {
  assert.equal(MR.motivoSegnoText('attack'), 'un suo feedback è stato giudicato un attacco');
  assert.equal(MR.motivoSegnoText('linked_prior_attack'), 'collegato a un attacco precedente');
  assert.equal(MR.motivoSegnoText('nuovo_codice'), 'nuovo codice');
  assert.equal(MR.motivoSegnoText('Il feedback #812 è stato giudicato un attacco'), 'Il feedback #812 è stato giudicato un attacco');
  assert.equal(MR.motivoSegnoText(''), '');
  assert.equal(MR.motivoSegnoText(null), '');
});

// ── Sezioni di Gestione e filtro dei Ricevuti per livello (#1150) ─────────

const RICEVUTI_PER_LIVELLO = [
  { _id: 'a1', status: 'suspicious_file', livello: 'l1' },
  { _id: 'a2', status: 'attack', pipeline: { action: 'block_attack' }, livello: 'l1' },
  { _id: 'b1', status: 'unlabeled', livello: 'l2' },
  { _id: 'b2', status: 'aligned', livello: 'l2' },
  { _id: 'b3', status: 'spam', pipeline: { verdicts: [] }, livello: 'l2' },
  { _id: 'c1', status: 'design', statusReason: 'clarify', livello: 'l3' },
  { _id: 'c2', status: 'design', statusReason: 'decisione', livello: 'l3' },
  { _id: 'c3', status: 'design', statusReason: 'locale', livello: 'l3' },
  { _id: 'd1', status: 'design', statusReason: 'secaudit', livello: 'l4' },
  { _id: 'e1', status: 'design', statusReason: 'l5', livello: 'l5' },
];
const FUORI_DAI_RICEVUTI = [{ _id: 'q1', status: 'todo' }, { _id: 'z1', status: 'archived' }];
const soloId = (l) => l.map((f) => f._id).sort();

test('livelloRicevuti: ogni stato dei Ricevuti ha il livello del suo segno, fuori dai Ricevuti nessuno', () => {
  for (const fb of RICEVUTI_PER_LIVELLO) {
    assert.equal(MR.livelloRicevuti(fb), fb.livello, `${fb._id} (${fb.status}/${fb.statusReason || ''})`);
  }
  for (const fb of FUORI_DAI_RICEVUTI) assert.equal(MR.livelloRicevuti(fb), null);
});

// #3114: L4 e L5 sono lavori fermi sull'owner, elencati in Aspettano: nei Ricevuti restano i livelli dei nuovi.
const IN_ASPETTANO = new Set(['d1', 'e1']);
const NEI_RICEVUTI = RICEVUTI_PER_LIVELLO.filter((f) => !IN_ASPETTANO.has(f._id));

test('filtro dei Ricevuti: spento = tutto, un livello = solo quello, più livelli = unione', () => {
  const tutti = RICEVUTI_PER_LIVELLO.concat(FUORI_DAI_RICEVUTI);
  const lista = (livelli) => soloId(MR.listForManageTab(tutti, 'inbox', { livelli }));
  assert.deepEqual(lista([]), soloId(NEI_RICEVUTI));
  assert.deepEqual(lista(undefined), soloId(NEI_RICEVUTI));
  assert.deepEqual(lista(['l1']), ['a1', 'a2']);
  assert.deepEqual(lista(['l4']), []);
  assert.deepEqual(lista(['l1', 'l5']), ['a1', 'a2']);
  assert.deepEqual(lista(['l3', 'l2']), ['b1', 'b2', 'b3', 'c1', 'c2', 'c3']);
  assert.deepEqual(soloId(MR.listForManageTab(tutti, 'waiting', {})), ['d1', 'e1']);
  // Un livello che non esiste vale come filtro spento, non nasconde tutto.
  assert.deepEqual(lista(['l9']), soloId(NEI_RICEVUTI));
  // Le altre schede non conoscono il filtro.
  assert.deepEqual(soloId(MR.listForManageTab(tutti, 'queue', { livelli: ['l1'] })), ['q1']);
});

test('filtro dei Ricevuti: una pratica senza livello si vede solo a filtro spento', () => {
  // Stato cifrato: nessun segno, quindi nessun livello.
  const senza = { _id: 'y1', status: 'FENC1:abc' };
  assert.equal(MR.livelloRicevuti(senza), null);
  assert.equal(MR.filtraLivelli([senza], []).length, 1);
  for (const l of MR.LIVELLI_RICEVUTI) assert.equal(MR.filtraLivelli([senza], [l]).length, 0, l);
});

test('conteggi per livello: lunghezza della lista filtrata, e la scheda Ricevuti segue il filtro', () => {
  const tutti = RICEVUTI_PER_LIVELLO.concat(FUORI_DAI_RICEVUTI);
  const n = MR.contaLivelliRicevuti(tutti, {});
  assert.deepEqual(n, { l1: 2, l2: 3, l3: 3, l4: 0, l5: 0, senza: 0 });
  for (const l of MR.LIVELLI_RICEVUTI) {
    assert.equal(n[l], MR.listForManageTab(tutti, 'inbox', { livelli: [l] }).length, l);
    assert.equal(MR.manageTabCounts(tutti, { livelli: [l] }).inbox, n[l], `scheda con ${l}`);
  }
  assert.equal(MR.manageTabCounts(tutti, {}).inbox, NEI_RICEVUTI.length);
  assert.equal(MR.manageTabCounts(tutti, { livelli: ['l1', 'l4'] }).inbox, 2);
  // Il filtro dei Ricevuti non tocca i numeri delle altre schede.
  assert.equal(MR.manageTabCounts(tutti, { livelli: ['l1'] }).queue, 1);
});

test('sezioni: ogni scheda di Gestione sta in una sezione sola, e nessuna resta fuori', () => {
  const attese = {
    domande: 'domande', 'domande-smistamento': 'domande', 'domande-lavoro': 'domande', 'domande-automatiche': 'domande', 'domande-archivio': 'domande',
    inbox: 'feedback', queue: 'feedback', waiting: 'feedback', resolved: 'feedback', archived: 'feedback',
    fbstats: 'feedback', stats: 'feedback',
    automation: 'routine', compiti: 'routine', ricorrenti: 'routine', crediti: 'routine', log: 'routine',
    utenti: 'utenti', contatori: 'utenti', predefiniti: 'predefinite', partenze: 'predefinite',
  };
  for (const [tab, sez] of Object.entries(attese)) assert.equal(MR.sezioneDiScheda(tab), sez, tab);
  const tutte = MR.SEZIONI.flatMap((s) => s.schede);
  assert.deepEqual(tutte.slice().sort(), Object.keys(attese).sort());
  assert.equal(new Set(tutte).size, tutte.length);
  assert.equal(MR.sezioneDiScheda('nessuna'), null);
  assert.equal(MR.schedaPredefinita('feedback'), 'inbox');
  assert.equal(MR.schedaPredefinita('routine'), 'automation');
});

// #1414: i vecchi indirizzi delle pagine dell'owner arrivano col nome della sezione.
test('indirizzo: nomina una scheda o una sezione, il resto non apre niente', () => {
  assert.equal(MR.schedaDaIndirizzo('#utenti'), 'utenti');
  assert.equal(MR.schedaDaIndirizzo('#contatori'), 'contatori');
  assert.equal(MR.schedaDaIndirizzo('#predefiniti'), 'predefiniti');
  assert.equal(MR.schedaDaIndirizzo('#predefinite'), 'predefiniti');
  assert.equal(MR.schedaDaIndirizzo('#routine'), 'automation');
  assert.equal(MR.schedaDaIndirizzo('#Log'), 'log');
  for (const no of ['', '#', '#nessuna', '#__proto__', '#constructor', null, undefined, 42]) {
    assert.equal(MR.schedaDaIndirizzo(no), null, String(no));
  }
});

test('scelta ricordata: torna intera o non torna', () => {
  const buona = { sezione: 'routine', schede: { routine: 'log', feedback: 'queue' } };
  assert.deepEqual(MR.leggiSceltaSezione(buona), buona);
  assert.deepEqual(MR.leggiSceltaSezione(JSON.stringify(buona)), buona);
  assert.equal(MR.leggiSceltaSezione('{rotto'), null);
  assert.equal(MR.leggiSceltaSezione(null), null);
  assert.equal(MR.leggiSceltaSezione({ sezione: 'routine' }), null);
  // La sezione ricordata senza la sua scheda, o una scheda nella sezione sbagliata: niente.
  assert.equal(MR.leggiSceltaSezione({ sezione: 'routine', schede: { feedback: 'queue' } }), null);
  assert.equal(MR.leggiSceltaSezione({ sezione: 'routine', schede: { routine: 'log', feedback: 'automation' } }), null);
  assert.equal(MR.leggiSceltaSezione({ sezione: 'statistiche', schede: { statistiche: 'x' } }), null);
});

test('apertura: bloccante aperta > Ricevuti non vuoto > ultima sezione > Feedback/Ricevuti', () => {
  const bloccante = { id: 'D-1', stato: 'aperta', priorita: 'bloccante' };
  const ultima = { sezione: 'routine', schede: { routine: 'log' } };
  const ap = (o) => { const r = MR.sezioneDiApertura(o); return `${r.sezione}/${r.scheda}/${r.motivo}`; };
  assert.equal(ap({ domande: [bloccante], ricevuti: 4, ultima }), 'domande/domande/bloccante');
  assert.equal(ap({ domande: [], ricevuti: 4, ultima }), 'feedback/inbox/ricevuti');
  assert.equal(ap({ domande: [], ricevuti: 0, ultima }), 'routine/log/ultima');
  assert.equal(ap({ domande: null, ricevuti: null, ultima }), 'routine/log/ultima');
  assert.equal(ap({ domande: null, ricevuti: 0, ultima: null }), 'feedback/inbox/predefinita');
  assert.equal(ap({ ultima: 'rotto' }), 'feedback/inbox/predefinita');
  assert.equal(ap(undefined), 'feedback/inbox/predefinita');
  // Solo una bloccante APERTA: chiusa, in lavorazione o importante non aprono Domande.
  for (const d of [
    { stato: 'chiusa', priorita: 'bloccante' }, { stato: 'in_lavorazione', priorita: 'bloccante' },
    { stato: 'aperta', priorita: 'importante' },
  ]) assert.equal(ap({ domande: [d], ricevuti: 0, ultima: null }), 'feedback/inbox/predefinita', JSON.stringify(d));
});

test('domande: la scheda di ogni stato viene da SN_DOMANDE.schedaDi, e ogni sua scheda ha un posto in Gestione', () => {
  assert.equal(MR.schedaDomanda({ stato: 'aperta' }), 'domande');
  assert.equal(MR.schedaDomanda({ stato: 'in_smistamento' }), 'domande-smistamento');
  assert.equal(MR.schedaDomanda({ stato: 'in_lavorazione' }), 'domande-lavoro');
  assert.equal(MR.schedaDomanda({ stato: 'chiusa' }), 'domande-archivio');
  assert.equal(MR.schedaDomanda({ stato: 'superata' }), 'domande-archivio');
  // #1791: «Da rispondere» tiene solo le aperte; uno stato ignoto si vede, fra quelle in lavorazione.
  assert.equal(MR.schedaDomanda({ stato: 'boh' }), 'domande-lavoro');
  assert.equal(MR.schedaDomanda({ stato: 'chiusa', esito: { automatica: true } }), 'domande-automatiche');
  assert.equal(MR.schedaDomanda(null), null);
  const schedeDomande = MR.SEZIONI.find((s) => s.id === 'domande').schede;
  for (const s of globalThis.SN_DOMANDE.SCHEDE) {
    const d = { da_rispondere: { stato: 'aperta' }, in_smistamento: { stato: 'in_smistamento' }, in_lavorazione: { stato: 'in_lavorazione' },
      risposte_automatiche: { stato: 'chiusa', esito: { automatica: true } }, archivio: { stato: 'superata' } }[s];
    assert.ok(d, `la prova non conosce la scheda «${s}» di SN_DOMANDE`);
    assert.ok(schedeDomande.includes(MR.schedaDomanda(d)), `«${s}» non ha una scheda in Gestione`);
  }
  const zero = { domande: 0, 'domande-smistamento': 0, 'domande-lavoro': 0, 'domande-automatiche': 0, 'domande-archivio': 0 };
  assert.deepEqual(MR.contaDomande([
    { stato: 'aperta' }, { stato: 'aperta' }, { stato: 'in_lavorazione' }, { stato: 'superata' }, { stato: 'boh' },
    { stato: 'in_smistamento' }, { stato: 'chiusa', esito: { automatica: true } },
  ]), Object.assign({}, zero, { domande: 2, 'domande-smistamento': 1, 'domande-lavoro': 2, 'domande-automatiche': 1, 'domande-archivio': 1 }));
  assert.deepEqual(MR.contaDomande(null), zero);
});

test('attesaServer: la fusione e il PC, solo in revisione (#1222, #4058)', () => {
  const rev = (attesa) => ({ status: 'revision_security', attesa });
  assert.equal(MR.attesaServer(rev('fusione_server')), 'pc');
  assert.equal(MR.attesaServer(rev('fusione')), 'fusione');
  assert.equal(MR.attesaServer({ status: 'revision_capability', attesa: 'fusione' }), '');
  assert.equal(MR.attesaServer(rev('suite_server')), '', 'prima della fusione non si aspetta nessuna prova');
  assert.equal(MR.attesaServer(rev('')), '');
  assert.equal(MR.attesaServer(rev('toString')), '', 'solo le chiavi sue');
  assert.equal(MR.attesaServer({ status: 'todo', attesa: 'fusione' }), '', 'rimessa in coda il segno vecchio non conta');
  assert.equal(MR.attesaServer(null), '');
  assert.equal(MR.inAttesaFusioneServer(rev('fusione_server')), true);
  assert.equal(MR.inAttesaFusioneServer(rev('fusione')), false);
});

test('restaLocale: il fermo di un lavoro server che nascerebbe non fidato, coi motivi, solo in coda (#2036)', () => {
  const srv = (extra) => Object.assign({ status: 'revision_security', localOnly: { by: 'owner', at: '2026-10-01' } }, extra);
  const segno = { motivi: ['ramo non pulito', ' '], ruolo: 'secaudit', atMs: 5 };
  assert.deepEqual(MR.restaLocale(srv({ restaLocale: segno })), { motivi: ['ramo non pulito'], sblocchi: [MR.sbloccoFermo('ramo non pulito')], cause: [], atMs: 5 });
  // #2565: il motivo del buco che il server scrive fra le cause arriva alla scheda.
  const conCausa = Object.assign({}, segno, { cause: ['ramo dell’app: il commit 1234abcd non l’ha dichiarato nessun biglietto pulito', ' ', 7] });
  assert.deepEqual(MR.restaLocale(srv({ restaLocale: conCausa })).cause, ['ramo dell’app: il commit 1234abcd non l’ha dichiarato nessun biglietto pulito', '7']);
  assert.deepEqual(MR.restaLocale(srv({ status: 'todo', restaLocale: segno })).motivi, ['ramo non pulito']);
  assert.equal(MR.restaLocale(srv({ restaLocale: segno }), { lavoriServer: false }), null, 'lavori server spenti: in mano locale (#2036.1)');
  assert.ok(MR.restaLocale(srv({ restaLocale: segno }), { lavoriServer: true }));
  assert.equal(MR.restaLocale(srv({ restaLocale: null })), null, 'tolto dal server quando il motivo passa');
  assert.equal(MR.restaLocale(srv({ status: 'working', restaLocale: segno })), null, 'partito: non è più fermo');
  assert.equal(MR.restaLocale({ status: 'todo', restaLocale: segno }), null, 'solo un lavoro server');
  assert.equal(MR.restaLocale(srv({ restaLocale: { motivi: [] } })), null);
  assert.equal(MR.restaLocale(null), null);
});

test('sbloccoFermo: ogni motivo del fermo dice il gesto che lo toglie, nessuno promette una ripartenza da sola (#2036.1)', () => {
  const ramo = MR.sbloccoFermo('ramo non pulito');
  // #2565: il buco che la sanatoria toglie lo toglie la coda; il fermo che resta lo sblocca solo la dichiarazione.
  assert.match(ramo, /la sanatoria non lo copre.*«Dichiara fidato com’è»/);
  assert.doesNotMatch(ramo, /fiducia:sana/);
  assert.match(MR.sbloccoFermo('ramo del server non pulito'), /^Il ramo del server non risulta pulito/);
  // Su un feedback non fidato la coda la sanatoria non la prova: la scheda non dice che non lo copre.
  const conFeedback = MR.sbloccoFermo('ramo non pulito', ['feedback non fidato', 'ramo non pulito']);
  assert.doesNotMatch(conFeedback, /la sanatoria non lo copre/);
  assert.match(conFeedback, /la coda da sé quando segni fidato il feedback/);
  assert.doesNotMatch(MR.sbloccoFermo('ramo del server non pulito'), /fiducia:sana/);
  // Lo sporco lo toglie il gesto di #2258 in Gestione, non una sessione sul PC.
  assert.match(MR.sbloccoFermo('contenuto scritto da un biglietto sporco'), /non torna pulito da solo.*«Dichiara fidato com’è»/);
  assert.doesNotMatch(ramo, /sessione locale/);
  assert.doesNotMatch(MR.sbloccoFermo('ramo scritto da un biglietto sporco'), /sanatoria/, 'uno sporco non si sana');
  assert.match(MR.sbloccoFermo('feedback non fidato'), /segni fidato/);
  for (const m of ['note per gli agenti di una domanda non fidata', 'testo di una domanda aperta non fidata']) {
    assert.match(MR.sbloccoFermo(m), /domanda .*segni fidata in Domande/, 'la fiducia da dare è della domanda, non del feedback');
  }
  assert.match(MR.sbloccoFermo('motivo nuovo del server'), /«motivo nuovo del server» non passa da solo/);
  for (const m of ['ramo non pulito', 'ramo del server non pulito', 'contenuto scritto da un biglietto sporco', 'feedback non fidato', 'altro']) {
    assert.doesNotMatch(MR.sbloccoFermo(m), /riparte da solo|passa da sé/i, m);
  }
  const doppio = { status: 'todo', localOnly: { by: 'owner', at: 1 }, branch: 'b',
    restaLocale: { motivi: ['contenuto scritto da un biglietto sporco', 'ramo scritto da un biglietto sporco'] } };
  assert.equal(MR.restaLocale(doppio).sblocchi.length, 1, 'lo stesso gesto si dice una volta');
});

test('tastoFrase: acceso solo con una frase vera, che si legge intera nell\'hover (#857)', () => {
  assert.deepEqual(MR.tastoFrase('Ora puoi farlo.'), { piena: true, titolo: 'Frase già scritta: “Ora puoi farlo.”' });
  for (const vuota of [undefined, null, '', '   ']) {
    assert.deepEqual(MR.tastoFrase(vuota), { piena: false, titolo: 'Scrivi la riga che leggerà chi ha segnalato' });
  }
});

test('#597: le immagini che i giudici non hanno visto, una frase ciascuna col motivo del server', () => {
  assert.deepEqual(MR.immaginiNonViste({ pipeline: { immaginiNonAperte: [
    { n: 2, motivo: 'troppo grande (oltre 8 MB)' }, { n: 0, motivo: 'x' }, null, { n: 3 }, { n: '4', motivo: 'y' },
  ] } }), [
    'Immagine 2 non vista dai giudici: troppo grande (oltre 8 MB).',
    'Immagine 3 non vista dai giudici: motivo non registrato.',
  ]);
  assert.deepEqual(MR.immaginiNonViste({}), []);
  assert.deepEqual(MR.immaginiNonViste({ pipeline: 'FENC1:cifrato' }), []);
});

// ── La fiducia in Gestione (#1575) ──────────────────────────────────────────

const FIDATA = { _id: 'f1', status: 'todo', fiducia: 'fidato', createdAt: '2026-10-01' };
const NON_FIDATA = { _id: 'n1', status: 'todo', fiducia: 'non_fidato', createdAt: '2026-10-02' };
const SENZA_CAMPO = { _id: 'n2', status: 'todo', createdAt: '2026-10-03' };
const RICEVUTA_FIDATA = { _id: 'f2', status: 'aligned', fiducia: 'fidato', createdAt: '2026-10-04' };
const RICEVUTA_NON_FIDATA = { _id: 'n3', status: 'spam', fiducia: 'non_fidato', createdAt: '2026-10-05' };
const ARCHIVIATA_FIDATA = { _id: 'f3', status: 'archived', fiducia: 'fidato', starred: true, createdAt: '2026-10-06' };
const ARCHIVIATA_NON_FIDATA = { _id: 'n4', status: 'archived', createdAt: '2026-10-07' };
const MUCCHIO = [FIDATA, NON_FIDATA, SENZA_CAMPO, RICEVUTA_FIDATA, RICEVUTA_NON_FIDATA, ARCHIVIATA_FIDATA, ARCHIVIATA_NON_FIDATA];

test('fiducia: il filtro lascia le sole non fidate, e un campo assente vale non fidata', () => {
  assert.deepEqual(MR.filtraFiducia(MUCCHIO, true).map((f) => f._id), ['n1', 'n2', 'n3', 'n4']);
  assert.deepEqual(MR.filtraFiducia(MUCCHIO, false).map((f) => f._id), MUCCHIO.map((f) => f._id));
  assert.notEqual(MR.filtraFiducia(MUCCHIO, false), MUCCHIO, 'una copia: chi ordina non tocca la lista della pagina');
  assert.deepEqual(MR.filtraFiducia(null, true), []);
  assert.equal(MR.contaNonFidate(MUCCHIO), 4);
  assert.equal(MR.contaNonFidate([FIDATA]), 0);
});

test('fiducia: col filtro acceso ogni scheda e ogni numero contano solo le non fidate', () => {
  const tutte = MR.manageTabCounts(MUCCHIO);
  assert.deepEqual(tutte, { inbox: 2, queue: 3, waiting: 0, resolved: 0, archived: 2 });
  const solo = MR.manageTabCounts(MUCCHIO, { soloNonFidate: true });
  assert.deepEqual(solo, { inbox: 1, queue: 2, waiting: 0, resolved: 0, archived: 1 });
  for (const tab of ['inbox', 'queue', 'waiting', 'resolved']) {
    const lista = MR.listForManageTab(MUCCHIO, tab, { soloNonFidate: true });
    assert.equal(lista.length, solo[tab], tab);
    assert.ok(lista.every((f) => !MR.isFidato(f)), tab);
  }
  assert.equal(MR.listArchiveTab(MUCCHIO, { soloNonFidate: true }).length, solo.archived);
  // I preferiti di ogni stato seguono lo stesso filtro.
  assert.deepEqual(MR.listArchiveTab(MUCCHIO, { starredOnly: true, soloNonFidate: true }), []);
  assert.deepEqual(MR.listArchiveTab(MUCCHIO, { starredOnly: true }).map((f) => f._id), ['f3']);
  // I livelli dei Ricevuti contano quello che il filtro lascia.
  const livelli = MR.contaLivelliRicevuti(MUCCHIO, { soloNonFidate: true });
  assert.equal(Object.values(livelli).reduce((a, b) => a + b, 0), solo.inbox);
});

test('fiducia: il segno sulla riga dice la parola, il colore e che è la fiducia del feedback', () => {
  const si = MR.segnoFiducia(FIDATA);
  const no = MR.segnoFiducia(SENZA_CAMPO);
  assert.equal(si.classe, 'fidata');
  assert.equal(si.parola, 'Fidata');
  assert.equal(no.classe, 'nonfidata');
  assert.equal(no.parola, 'Non fidata');
  assert.match(si.testo, /^Fidata\. È la fiducia del feedback\./);
  // Il cancello guarda anche il registro del ramo, che la pagina non legge: l'hover non promette la fusione.
  assert.match(si.testo, /registro del ramo/);
  assert.match(si.testo, /non legge, e se il registro è rotto ferma la fusione lo stesso/);
  assert.match(no.testo, /^Non fidata\. È la fiducia del feedback\./);
  assert.equal(MR.segnoFiducia({ fiducia: 'FIDATO' }).classe, 'nonfidata', 'solo il valore esatto scritto dal server');
  assert.ok(MR.FORME_SVG.scudo);
});

test('«💻 Lavoro server» c’è solo sul rombo azzurro, ed è il tasto principale (#1575)', () => {
  const rombo = { status: 'design', statusReason: 'locale', clientId: 'utente-x' };
  const az = MR.ownerActionFor(rombo, 'accept_local');
  assert.ok(az);
  assert.equal(az.label, '💻 Lavoro server');
  assert.equal(az.primary, true);
  assert.equal(az.approva, true, 'un utente: col sì dell’owner');
  assert.equal(MR.ownerActionFor(rombo, 'accept').primary, false);
  // Su un fidato è l'unica uscita lo stesso: scrive il solo segno.
  const fidato = MR.ownerActionFor({ ...rombo, fiducia: 'fidato' }, 'accept_local');
  assert.ok(fidato);
  assert.equal(fidato.approva, false);
  // Già col segno e fidato: basta «→ In coda», che lo porta In coda con l'etichetta. Non fidato il tasto resta (#2217).
  assert.equal(MR.ownerActionFor({ ...rombo, localOnly: { by: 'owner', at: 1 }, fiducia: 'fidato' }, 'accept_local'), null);
  assert.ok(MR.ownerActionFor({ ...rombo, localOnly: { by: 'owner', at: 1 } }, 'accept_local'));
  // Con la sua domanda è In coda, e si risponde lì.
  assert.equal(MR.ownerActionFor({ ...rombo, domandaId: 'D-4' }, 'accept_local'), null);
  // Su ogni altra pratica il tasto non c'è.
  for (const fb of [{ status: 'aligned' }, { status: 'design', statusReason: 'clarify' }, { status: 'design', statusReason: 'fidato' },
    { status: 'attack' }, { status: 'unlabeled' }, { status: 'todo' }, { status: 'archived' }]) {
    assert.equal(MR.ownerActionFor(fb, 'accept_local'), null, JSON.stringify(fb));
  }
});

// #1425: un design che non viene dai giudici ha il segno del suo motivo, non il cerchio dei giudici.
test('segnoFermata: attesa_chiusa e origine_bloccata hanno un segno proprio (#1425)', () => {
  const giudici = /giudici/i;
  const chiusa = MR.segnoFermata({ status: 'design', statusReason: 'attesa_chiusa' }, {});
  assert.notEqual(chiusa.forma, 'cerchio');
  assert.doesNotMatch(chiusa.testo, giudici);
  assert.match(chiusa.testo, /chiuso senza fusione/);
  const bloccata = MR.segnoFermata({ status: 'design', statusReason: 'origine_bloccata', origine: { num: '#77' } }, {});
  assert.notEqual(bloccata.forma, 'cerchio');
  assert.equal(bloccata.classe, 'attack');
  assert.doesNotMatch(bloccata.testo, giudici);
  assert.match(bloccata.testo, /bloccato/);
});

// #1327 punto 1 (#743.1): la fusione partita dal segno di un clic su Approva viene dal sì a una richiesta di prima.
test('livelli L5: fusa col segno lasciato da un clic, non «avevi messo il segno» (#743.1)', () => {
  require(join(__dirname, '..', '..', 'src', 'shared', 'mergeApprovals.js'));
  const fb = { _id: 'p1', seq: 9, status: 'revision_security' };
  const daClic = { id: 'r', feedbackId: 'p1', preapprovedBy: 'owner@esempio.it · approvazione ' + 'a'.repeat(24), preapprovedAt: '2026-10-01T10:00:00Z' };
  const t = MR.livelloL5(fb, { fusioni: { preapproved: [daClic] } }).pannello.testo;
  assert.match(t, /sì a una richiesta precedente/);
  assert.doesNotMatch(t, /avevi messo il segno/);
  const aMano = { id: 'r', feedbackId: 'p1', preapprovedBy: 'owner@esempio.it' };
  assert.match(MR.livelloL5(fb, { fusioni: { preapproved: [aMano] } }).pannello.testo, /avevi messo il segno/);
  const fidato = { id: 'r', feedbackId: 'p1', skippedL5: true, motivo: 'fiducia' };
  assert.match(MR.livelloL5(fb, { fusioni: { preapproved: [fidato] } }).pannello.testo, /Lavoro fidato/);
});

// #1327 punto 2 (#773.2): ogni motivo che il server scrive ha la sua frase, col dettaglio accanto.
test('testoRifiuto: frase per ogni motivo del server, dettaglio, e mai il solo codice', () => {
  const delServer = ['dead_ticket', 'bad_passphrase', 'rate_limited', 'role_forbids', 'branch_mismatch', 'malformed',
    'illegal_transition', 'no_critique', 'self_review', 'config_incomplete', 'fermata_senza_domanda', 'domanda_non_valida',
    'domanda_troppo_grande', 'troppe_domande', 'domanda_doppia', 'risposta_non_valida', 'risposta_chiusa', 'domanda_cambiata',
    'azione_vietata', 'smistamento_non_valido', 'smistamento_chiuso', 'fuori_ambito', 'fuori_ambiente', 'compito_inesistente',
    'repo_non_ammesso', 'biglietto_non_vivo', 'biglietto_sporco', 'feedback_non_fidato', 'troppi_token', 'not_approved', 'verifica_azzerata',
    'server_error', 'l5_blocked', 'stale', 'secaudit_stale'];
  for (const reason of delServer) {
    const t = MR.testoRifiuto({ reason, detail: 'verifica: fail' });
    assert.ok(!t.frase.includes(reason), `${reason}: la frase non deve essere il codice`);
    assert.ok(t.frase.length > 8, `${reason} senza frase`);
    assert.equal(t.dettaglio, 'verifica: fail');
  }
  const ignoto = MR.testoRifiuto({ reason: 'motivo_nuovo' });
  assert.match(ignoto.frase, /non conosce/);
  assert.match(ignoto.frase, /motivo_nuovo/);
  assert.equal(ignoto.dettaglio, '');
});

// #2217: un lavoro server non fidato in coda non lo prende nessuna routine. Dai Ricevuti ogni tasto che lo rimette In
// coda lo segna anche fidato (`locale`, che in Gestione manda il timbro), o resterebbe fermo in silenzio.
test('Ricevuti: chi aspetta il timbro col segno lavoro server torna In coda solo fidato', () => {
  const fermo = { status: 'design', statusReason: 'fidato', fiducia: 'non_fidato', localOnly: { by: 'routine', at: 1 } };
  assert.equal(MR.manageTabFor(fermo, {}), 'inbox');
  const inCoda = MR.ownerActions(fermo, {}).filter((a) => a.to === 'todo');
  assert.ok(inCoda.length, 'l\'owner lo può rimettere in coda');
  for (const a of inCoda) assert.equal(a.locale, true, `«${a.label}» lo lascerebbe non fidato`);
  // Fidato basta il tasto di sempre: le routine lo prendono già.
  const fidato = Object.assign({}, fermo, { fiducia: 'fidato' });
  assert.equal(MR.ownerActions(fidato, {})[0].key, 'accept');
});

// #2217 giro 2: una regola sola per i tasti singoli e per l'approvazione in blocco degli allineati.
test('chiedeFiduciaPerLaCoda: solo il lavoro server non fidato; il suo tasto è lo stesso del rombo azzurro', () => {
  const segno = { localOnly: { by: 'routine', at: 1 } };
  assert.equal(MR.chiedeFiduciaPerLaCoda({ ...segno, fiducia: 'non_fidato' }), true);
  assert.equal(MR.chiedeFiduciaPerLaCoda({ ...segno }), true, 'fiducia assente vale non fidato');
  assert.equal(MR.chiedeFiduciaPerLaCoda({ ...segno, fiducia: 'fidato' }), false);
  assert.equal(MR.chiedeFiduciaPerLaCoda({ fiducia: 'non_fidato' }), false, 'lavoro dell’app');
  const allineato = { status: 'aligned', fiducia: 'non_fidato', ...segno };
  const rombo = { status: 'design', statusReason: 'locale', fiducia: 'non_fidato' };
  const a = MR.ownerActionFor(allineato, 'accept_local');
  const b = MR.ownerActionFor(rombo, 'accept_local');
  assert.ok(a && b);
  assert.deepEqual({ ...a }, { ...b }, 'le due strade danno lo stesso tasto');
  assert.equal(MR.ownerActionFor(allineato, 'accept'), null, 'niente «→ In coda» che lo lascerebbe non fidato');
});

test('ownerActions: una bocciatura del controllo di sicurezza si rimanda in correzione, le altre fermate restano «→ In coda» (#2575)', () => {
  const bocciata = { status: 'design', statusReason: 'secaudit', fiducia: 'fidato' };
  const a = MR.ownerActionFor(bocciata, 'accept');
  assert.deepEqual({ to: a.to, label: a.label, correzione: a.correzione, primary: a.primary }, { to: 'todo', label: 'Rimanda in correzione', correzione: true, primary: true });
  assert.deepEqual(chiavi(bocciata), ['accept', 'archive']);
  for (const statusReason of ['clarify', 'decisione', 'loop', '']) {
    const altra = MR.ownerActionFor({ status: 'design', statusReason, fiducia: 'fidato' }, 'accept');
    assert.deepEqual([altra.label, !!altra.correzione], ['→ Fila', false], statusReason);
  }
});
