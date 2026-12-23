// #3367, giro 4: un pacchetto chiuso «✓ Risolto» dall'owner in Gestione non porta la versione. Verificato, tiene i suoi originali.
import { test, expect } from '@playwright/test';
import '../../../src/shared/constants.js';
import '../../../src/shared/feedbackTransitions.js';
import '../../../src/shared/feedbackStatus.js';
import '../../../src/shared/domande.js';
import '../../../src/shared/feedbackAttese.js';
import '../../../src/shared/manageReview.js';

const fb = (id, seq, status, extra) => ({ _id: id, seq, subSeq: 0, name: `T ${id}`, status, createdAt: '2026-11-10T10:00:00Z', ...extra });

test('r1 un pacchetto risolto a mano, senza versione, e poi archiviato non rimette i suoi originali fra i Risolti', () => {
  const MR = globalThis.SN_MANAGE_REVIEW;
  const originali = [
    fb('a', 9, 'done', { unitoIn: 'p', statusReason: 'pacchetto' }),
    fb('b', 10, 'done', { unitoIn: 'p', statusReason: 'pacchetto' }),
  ];
  const conti = (status) => MR.manageTabCounts(
    [fb('p', 3, status, { unisce: [{ id: 'a', num: '#9' }, { id: 'b', num: '#10' }] }), ...originali], { releasedVersion: '9.9.9' },
  );
  expect(conti('done').resolved, 'risolto a mano: nei Risolti sta il pacchetto').toBe(1);
  expect(conti('archived').resolved, 'archiviato dopo la verifica: i due originali sono già risolti con lui').toBe(0);
});
