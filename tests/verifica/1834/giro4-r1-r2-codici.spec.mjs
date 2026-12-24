// Verifica #1834 giro 4: codici d'accesso che questo lavoro lascia passare e un'etichetta innocua ancora coperta.

import { test, expect } from '../../fixtures/electron.mjs';
import { letturaDellaPagina } from './lettura.mjs';

test('r1 un codice d\'accesso con l\'etichetta in maiuscolo resta coperto', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const letta = await letturaDellaPagina(app, openTab, testServer,
    `<p>Secure Code: 482913. Do not share it with anyone.</p><p>Codice Sicuro: 730561</p><p>Codice Consenso: 551902</p>
     <p>Codice Identità: 640217</p><p>Vault Code: 912374</p>`);
  for (const c of ['482913', '730561', '551902', '640217', '912374']) expect.soft(letta, c).not.toContain(c);
});

test('r2 «Il tuo codice abbonamento annuale: …» arriva col numero', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const letta = await letturaDellaPagina(app, openTab, testServer,
    '<p>Il tuo codice abbonamento annuale: 48291375</p><p>Il codice corso online: 4829</p>');
  expect.soft(letta, 'abbonamento').toContain('Il tuo codice abbonamento annuale: 48291375');
  expect.soft(letta, 'corso').toContain('Il codice corso online: 4829');
});
