// #3539: un ramo in conflitto con main riparte da solo la prima volta, e chi riprende trova nel ruolo cosa fare dei file
// in conflitto che riceve nel payload.
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { readRoleInstructions } = await import('../../scripts/dispatch.mjs');

test('il ruolo di chi riprende dice di unire main per primo, e come dichiarare che non ci è riuscito', () => {
  const ruolo = readRoleInstructions('fixer', { caso: 'ripresa' });
  assert.match(ruolo, /`unisciMain`, se c'è/);
  assert.match(ruolo, /`conflittiConMain`/);
  assert.match(ruolo, /--guasto "guasto: ramo vecchio: /);
});
