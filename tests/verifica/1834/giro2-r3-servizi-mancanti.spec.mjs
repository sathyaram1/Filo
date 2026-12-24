// Verifica #1834 giro 2: servizi noti col nome di una parola comune che mancano dall'elenco (D-447): su main il loro
// codice d'accesso restava coperto.

import { test, expect } from '../../fixtures/electron.mjs';
import { letturaDellaPagina } from './lettura.mjs';

test('r3 il codice d\'accesso di un servizio noto col nome comune resta coperto', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const letta = await letturaDellaPagina(app, openTab, testServer,
    '<p>Il tuo codice Libero è 482913</p><p>Credit Agricole code: 730561</p><p>Just Eat code: 551902</p>');
  expect.soft(letta, 'Libero').not.toContain('482913');
  expect.soft(letta, 'Crédit Agricole').not.toContain('730561');
  expect.soft(letta, 'Just Eat').not.toContain('551902');
});
