// #2120, giro 2, rilievo 1: le versioni pubblicate si leggono solo dall'elenco delle àncore, che in produzione è vuoto.
import { test, expect } from '@playwright/test';
import { avvia, U } from './banco.mjs';

test('r1 ritirata l\'ultima, senza nessuna àncora sul server arriva comunque l\'ultima buona', async () => {
  const { u, mondo } = await avvia({ ancorate: [], ritirate: ['0.3.12'] });
  expect(u.scaricate).toEqual(['0.3.11']);
  // E mai la ritirata, nemmeno se si insiste.
  mondo.ritirate = ['0.3.12', '0.3.11'];
  await u.giro();
  await U.aggiornaDaChat();
  expect(u.scaricate).toEqual(['0.3.11']);
});
