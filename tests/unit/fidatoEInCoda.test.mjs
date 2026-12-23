// #3140: «Fidato e in coda» c'è solo sui non fidati di una sessione locale con la prova del mittente, che si possono
// mettere in coda; mai sugli utenti, su un segnalato o su una correzione del controllo di sicurezza.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/shared/feedbackStatus.js';
import '../../src/shared/mittenti.js';
import '../../src/shared/manageReview.js';

const MR = globalThis.SN_MANAGE_REVIEW;
const locale = (over = {}) => Object.assign({ _id: 'x', status: 'aligned', statusPublic: 'open', clientId: 'local:sessione', senderProof: 'admin' }, over);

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
  };
  for (const [nome, fb] of Object.entries(casi)) assert.equal(MR.fidatoEInCoda(fb), null, nome);
});
