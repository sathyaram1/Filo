// #3881 giro 1, rilievo 1: un lavoro che aspetta il manutentore non compare in Gestione fra le cose ferme sull'owner.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const SHARED = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src', 'shared');
for (const f of ['feedbackStatus', 'feedbackAttese', 'mergeApprovals', 'domande', 'manageReview']) require(join(SHARED, `${f}.js`));

test('r1: riallineamenti finiti, il lavoro è del manutentore: Gestione non dice che aspetta l’owner', () => {
  const M = globalThis.SN_MANAGE_REVIEW;
  const ramo = 'worker/a1-20261224T100000Z';
  const richiesta = {
    id: 'r1', feedbackId: 'a1', branch: ramo, origin: 'routine', outcome: 'conflict', used: true, decidedAtMs: 1, realignBlocked: { motivo: 'tetto' },
  };
  const fb = {
    _id: 'a1', seq: 3699, fiducia: 'fidato', status: 'todo', statusReason: 'arenato', branch: ramo,
    fermoManutentore: { tipo: 'guasto', gruppo: 'guasto: lavoro arenato', atMs: 1, fiducia: 'fidato' },
  };
  expect(M.fermoSullOwner(fb, { fusioni: { pending: [], failed: [richiesta], recent: [] } })).toBeFalsy();
});
