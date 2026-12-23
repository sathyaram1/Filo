// #3367, giro 4: un originale che ha già avuto il suo esito (chiuso col pacchetto e verificato, o riaperto e risolto da solo)
// non è più tenuto dal pacchetto.
import { test, expect } from '@playwright/test';
import '../../../src/shared/constants.js';
import '../../../src/shared/feedbackTransitions.js';
import '../../../src/shared/feedbackStatus.js';
import '../../../src/shared/domande.js';
import '../../../src/shared/feedbackAttese.js';
import '../../../src/shared/manageReview.js';
import '../../../src/shared/feedbackClientIdHash.js';
import '../../../src/shared/feedbackPublicView.js';

const P = { _id: 'p', seq: 3, subSeq: 0, status: 'done', resolvedInVersion: '0.3.20', unisce: [{ id: 'a', num: '#9' }, { id: 'b', num: '#10' }] };
const risolto = {
  _id: 'a', seq: 9, subSeq: 0, name: 'Il menu', createdAt: '2026-11-10T10:00:00Z', clientIdHash: 'h', priority: 1, unitoIn: 'p',
  status: 'done', statusReason: 'pacchetto', userNote: 'Adesso il menu si apre.', resolvedInVersion: '0.3.20',
};

test('r2 un originale risolto col pacchetto e poi archiviato dopo la verifica tiene la sua scheda pubblica', () => {
  const V = globalThis.SN_FEEDBACK_PUBLIC_VIEW;
  const card = V.cardFor(risolto, [P]);
  expect(card).toBeTruthy();
  const verificato = { ...risolto, status: 'archived' };
  expect(V.cardFor({ ...verificato, unitoIn: undefined }, [P]), 'una segnalazione qualunque la tiene').toBeTruthy();
  expect(V.planSync([{ _id: 'a', ...card }], [P, verificato], { complete: true }).remove, 'chi l’ha mandata non la ritrova più').toEqual([]);
});

test('r2 un originale riaperto e risolto da solo sta nei Risolti', () => {
  const MR = globalThis.SN_MANAGE_REVIEW;
  const daSolo = { ...risolto, statusReason: '', resolvedInVersion: '0.3.30', userNote: 'Si apre anche col tasto destro.' };
  expect(MR.manageTabCounts([P, daSolo], { releasedVersion: '9.9.9' }).resolved, 'il pacchetto e il lavoro nuovo, da verificare').toBe(2);
});
