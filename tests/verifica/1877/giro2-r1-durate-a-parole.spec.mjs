// Verifica #1877 giro 2, rilievo 1: le durate chieste a parole si leggono nell'unità detta dall'utente.
// «30 secondi» di suoneria non sono 30 minuti, «2h» non sono 2 minuti, «un'ora e mezza» non è un'ora.

import { test, expect } from '../../fixtures/electron.mjs';

const chiedi = (app, chiave, valore) => app.evaluate((_e, [k, v]) =>
  globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: k, valore: v }), [chiave, valore]);
const durate = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).suoneriaDurata);

test('r1 «la suoneria suona 30 secondi» non diventa mezz’ora', async ({ app }) => {
  await chiedi(app, 'durata suoneria', '30 secondi');
  expect((await durate(app)).minuti, 'trenta secondi non sono trenta minuti').not.toBe(30);
});

test('r1 «bip per 2h» sono due ore, non due minuti', async ({ app }) => {
  await chiedi(app, 'durata bip', '2h');
  expect((await durate(app)).bipMinuti).toBe(120);
});

test('r1 «bip per un’ora e mezza» sono novanta minuti, non sessanta', async ({ app }) => {
  await chiedi(app, 'durata bip', "un'ora e mezza");
  expect((await durate(app)).bipMinuti).toBe(90);
});
