// Prova del giro 1, rilievo 1: la lettura dello stato vero di una sessione «mai arrivata» che il ruolo del manutentore
// prescrive deve poggiare su ciò che lo strumento restituisce. get_session non dà gli eventi (non c'è un campo eventi, e
// list_events non è fra gli strumenti della sessione): dà status_bucket, usage (token e costo), created_at e updated_at.

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r1 il ruolo dice da quale dato di get_session si riconosce una sessione mai partita', () => {
  const ruolo = readFileSync(join(ROOT, 'routines', 'roles', 'manutentore.md'), 'utf8').replace(/\s+/g, ' ');
  const i = ruolo.indexOf('Una `mai_arrivata` che resta tale');
  expect(i, 'la lettura con l\'id sta nel ruolo').toBeGreaterThan(0);
  const pezzo = ruolo.slice(i, i + 900);
  // «nessun evento» è un dato che get_session non porta: o il ruolo nomina lo strumento che gli eventi li dà, o non li promette.
  const promettiEventi = /nessun evento/.test(pezzo) && !/list_events/.test(pezzo);
  expect(promettiEventi, 'il ruolo promette una lettura degli eventi che get_session non dà').toBe(false);
  // Il dato che c'è davvero e separa «mai partita» da «partita e ferma»: il consumo, o le due ore di creazione e aggiornamento.
  expect(pezzo).toMatch(/usage|cost_usd|token|updated_at/);
});
