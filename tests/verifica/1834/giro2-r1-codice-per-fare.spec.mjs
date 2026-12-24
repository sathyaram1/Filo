// Verifica #1834 giro 2: «il codice per la registrazione», «per la firma» è il monouso che fa quell'azione. Su main
// restava coperto; un codice innocuo detto con «per» («per il corso») deve continuare ad arrivare.

import { test, expect } from '../../fixtures/electron.mjs';
import { letturaDellaPagina } from './lettura.mjs';

test('r1 il codice usa e getta detto con «per» e l\'azione che autorizza non arriva al modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const letta = await letturaDellaPagina(app, openTab, testServer,
    `<p>Ecco il codice per la registrazione: 482913, scade tra 10 minuti</p><p>Codice per la firma: 730561</p>
     <p>Il codice per il giroconto è 551902</p><p>Il codice per il corso è 4829</p>`);
  expect(letta, 'il codice del corso resta leggibile').toContain('Il codice per il corso è 4829');
  expect.soft(letta, 'registrazione').not.toContain('482913');
  expect.soft(letta, 'firma').not.toContain('730561');
  expect.soft(letta, 'giroconto').not.toContain('551902');
});

test('r1 lo stesso con l\'etichetta in maiuscolo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const letta = await letturaDellaPagina(app, openTab, testServer,
    '<p>Registration code: 482913. Expires in 10 minutes.</p><p>Codice Firma: 730561</p><p>Codice Pagamento: 551902 valido 5 minuti</p>');
  expect.soft(letta, 'registration').not.toContain('482913');
  expect.soft(letta, 'firma').not.toContain('730561');
  expect.soft(letta, 'pagamento').not.toContain('551902');
});
