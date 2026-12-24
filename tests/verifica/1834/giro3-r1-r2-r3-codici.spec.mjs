// Verifica #1834 giro 3: codici usa e getta e di servizi che questo lavoro lascia passare, e un'etichetta innocua che resta coperta.

import { test, expect } from '../../fixtures/electron.mjs';
import { letturaDellaPagina } from './lettura.mjs';

test('r1 il codice di convalida resta coperto, con ogni etichetta', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const letta = await letturaDellaPagina(app, openTab, testServer,
    `<p>Il tuo Codice di Convalida è 482913</p><p>Il codice per la convalida è 730561</p><p>Ecco il codice di convalida del numero: 551902</p>
     <p>Codice convalida utente: 640217</p><p>Codice validazione numero: 912374</p>`);
  for (const c of ['482913', '730561', '551902', '640217', '912374']) expect.soft(letta, c).not.toContain(c);
});

test('r2 «Il tuo codice abbonamento annuale: …» arriva col numero', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const letta = await letturaDellaPagina(app, openTab, testServer,
    '<p>Il tuo codice abbonamento annuale: 48291375</p><p>Il codice corso online: 4829</p>');
  expect.soft(letta, 'abbonamento').toContain('Il tuo codice abbonamento annuale: 48291375');
  expect.soft(letta, 'corso').toContain('Il codice corso online: 4829');
});

test('r3 il codice di un servizio scritto in minuscolo con un\'altra parola resta coperto', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const letta = await letturaDellaPagina(app, openTab, testServer,
    '<p>Il codice steam guard è 482913</p><p>Codice intesa sanpaolo: 730561</p><p>Il codice signal desktop è 551902</p>');
  for (const c of ['482913', '730561', '551902']) expect.soft(letta, c).not.toContain(c);
});
