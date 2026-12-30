// #2970: la priorità mai scritta non è lo 0 scelto, per la Gestione come per il server.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/shared/feedbackTransitions.js';
import '../../src/shared/manageReview.js';

const MR = globalThis.SN_MANAGE_REVIEW;

test('lo strumento del manutentore dice le mai assegnate: nella riga della scheda e nello stato', async () => {
  const M = await import('../../scripts/manutentore.mjs');
  assert.match(M.rigaSchedaServer({ num: '2617', priorita: null, prioritaMaiScritta: true, stato: 'todo' }), /p– \(mai assegnata\)/);
  assert.match(M.rigaSchedaServer({ num: '2618', priorita: 0, prioritaMaiScritta: false, stato: 'todo' }), /#2618 · p0 ·/);
  assert.match(M.rigaSchedaServer({ num: '2619', priorita: null, stato: 'todo' }), /p\?/, 'un’illeggibile resta un punto di domanda');
  assert.deepEqual(M.rigaSenzaPriorita({ numeri: ['2617', '2880'] }), ['Senza priorità (2), da assegnare: #2617, #2880.']);
  assert.deepEqual(M.rigaSenzaPriorita({ numeri: [] }), []);
  assert.match(M.rigaSenzaPriorita({ errore: 'giù' })[0], /non letti/);
  assert.match(M.righeStato({ senzaPriorita: { numeri: ['2617'] } }).join('\n'), /Senza priorità \(1\)/);
});

test('la priorità mai scritta non è lo 0 scelto', () => {
  for (const fb of [{}, { priority: null }, { priority: '' }]) assert.equal(MR.prioritaMaiScritta(fb), true, JSON.stringify(fb));
  for (const fb of [{ priority: 0 }, { priority: 2 }, { priority: 'FENC1:illeggibile' }]) assert.equal(MR.prioritaMaiScritta(fb), false, JSON.stringify(fb));
  assert.equal(MR.priorityOf({}), 0, 'l’ordine della lista resta quello di prima');
});
