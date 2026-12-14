// Verifica #781 giro 1: la scheda della capacità promette che Filo non fa mai pagamenti e acquisti, ma un clic su
// «Acquista» o «Paga ora» in un'altra applicazione parte dopo «conferma». La promessa e il comportamento devono dire uguale.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/targetClassify.js');
require('../../../src/shared/capabilities.js');

test('r2 quello che Filo dice di non fare con le altre applicazioni è quello che il codice ferma', () => {
  const C = globalThis.SN_TARGET_CLASSIFY;
  const cap = globalThis.SN_CAPABILITIES.get('use-other-apps');
  expect(cap, 'la capacità c\'è').toBeTruthy();
  const promette = /acquist|pagament/i.test(String(cap.doesNot || ''));
  const livelli = ['Acquista', 'Paga ora', 'Conferma ordine'].map((name) => C.classifyDetail(
    { app: 'Negozio', window: 'Carrello - Negozio', role: 'Button', name, resolvedBy: 'tree' }, 'click').level);
  // O i pagamenti stanno sul pavimento, o la scheda non promette che Filo non li fa mai.
  if (promette) expect(livelli, 'la scheda dice «non tocca mai pagamenti e acquisti»').toEqual(['floor', 'floor', 'floor']);
});
