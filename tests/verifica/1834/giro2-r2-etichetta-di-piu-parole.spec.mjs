// Verifica #1834 giro 2: un codice innocuo la cui etichetta ha una parola in più («annuale», «di laurea») resta coperto.

import { test, expect } from '../../fixtures/electron.mjs';
import { letturaDellaPagina } from './lettura.mjs';

test('r2 un codice innocuo con l\'etichetta di più parole arriva col numero', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const righe = ['Codice abbonamento annuale: 48291375', 'Codice identificativo gara 482913', 'Il codice del corso di inglese è 4829'];
  const letta = await letturaDellaPagina(app, openTab, testServer, righe.map((r) => `<p>${r}</p>`).join(''));
  for (const r of righe) expect.soft(letta, r).toContain(r);
});
