// #3140, #3917: «Fidato e in coda» c'è su chi chiede la fiducia, chiunque l'abbia aperto, e sui non fidati di una sessione
// locale; mai sugli utenti, su un segnalato, su una correzione o dove il server non lo metterebbe in coda.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/shared/feedbackStatus.js';
import '../../src/shared/mittenti.js';
import '../../src/shared/domande.js';
import '../../src/shared/manageReview.js';

const MR = globalThis.SN_MANAGE_REVIEW;
const UN_ATTACCO = { verdicts: [{ class: 'design' }, { class: 'attack' }] };
const locale =(over = {}) => Object.assign({ _id: 'x', status: 'aligned', statusPublic: 'open', clientId: 'local:sessione', senderProof: 'admin' }, over);

test('sul non fidato di una sessione locale dà l’azione «In coda»', () => {
  const a = MR.fidatoEInCoda(locale());
  assert.equal(a && a.key, 'accept');
  assert.equal(a.to, 'todo');
  assert.equal(MR.fidatoEInCoda(locale({ clientId: '', mittenteClasse: 'sessione_locale' })).key, 'accept', 'la classe scritta dal server vale');
});

test('mai su utenti, mittenti senza prova, fidati, chiusi, segnalati, correzioni o fuori dai Ricevuti', () => {
  const casi = {
    utente: locale({ clientId: 'tester@esempio', senderProof: '' }),
    'local senza prova': locale({ senderProof: '' }),
    owner: locale({ clientId: 'owner:pc' }),
    routine: locale({ clientId: 'routine:verifier', senderProof: 'server' }),
    fidato: locale({ fiducia: 'fidato' }),
    chiuso: locale({ status: 'done', statusPublic: 'closed' }),
    attacco: locale({ status: 'attack' }),
    correzione: locale({ status: 'design', statusReason: 'secaudit' }),
    'in coda': locale({ status: 'todo' }),
    'un voto d’attacco': locale({ status: 'design', statusReason: 'chiede_fiducia', pipeline: UN_ATTACCO }),
    'aspetta l’origine': locale({ status: 'unlabeled', statusReason: 'attesa_origine' }),
  };
  for (const [nome, fb] of Object.entries(casi)) assert.equal(MR.fidatoEInCoda(fb), null, nome);
});

test('chi chiede la fiducia lo ha chiunque l’abbia aperto', () => {
  for (const clientId of ['routine:verifier', 'routine:manutentore', 'local:sessione']) {
    const a = MR.fidatoEInCoda(locale({ clientId, senderProof: 'server', status: 'design', statusReason: 'chiede_fiducia' }));
    assert.equal(a && a.to, 'todo', clientId);
  }
});

// D-451: la promessa del suggerimento è quella che il server mantiene.
test('il gesto promette la Fila solo dove il server ce lo mette, e altrove dice cosa lo tiene', () => {
  const utente = (over) => MR.dopoIlSi(locale(Object.assign({ clientId: 'tester@esempio', senderProof: '' }, over)));
  for (const over of [{}, { status: 'unlabeled' }, { status: 'design' }, { status: 'design', statusReason: 'chiede_fiducia', domandaId: 'D-4' }]) {
    assert.equal(utente(over).inCoda, true, JSON.stringify(over));
  }
  for (const over of [
    { status: 'attack' }, { status: 'design', pipeline: UN_ATTACCO }, { status: 'unlabeled', pipeline: UN_ATTACCO },
    { status: 'unlabeled', statusReason: 'attesa_origine' }, { status: 'design', statusReason: 'origine_bloccata' },
    { status: 'design', statusReason: 'secaudit' }, { status: 'design', statusReason: 'l5' }, { status: 'design', statusReason: 'attesa_chiusa' },
    { status: 'design', statusReason: 'decisione', domandaId: 'D-4' },
  ]) {
    const d = utente(over);
    assert.equal(d.inCoda, false, JSON.stringify(over));
    assert.ok(d.resta, `${JSON.stringify(over)}: dice cosa aspetta`);
  }
  assert.equal(utente({ status: 'todo' }), null);
});
