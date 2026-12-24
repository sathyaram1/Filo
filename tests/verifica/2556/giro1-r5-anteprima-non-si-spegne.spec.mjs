// #2556 punti 5 e 7, filo_design.txt § PERSONALIZZAZIONE: «ogni funzione ha il suo interruttore, nelle impostazioni
// avanzate o chiedendolo a Filo». L'anteprima ha solo un'attesa, al più di 2 secondi, e «spenta» è rifiutata.
import { test, expect } from '../../fixtures/electron.mjs';

test('r5 chiesto a Filo di spegnere l\'anteprima del tasto destro, si spegne', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const r = await app.evaluate(async () => globalThis.__filoHandlers.executeFiloAction(
    { type: 'IMPOSTA_PREFERENZA', chiave: 'menu_icone_anteprima', valore: 'spenta' }, { confirmed: true }));
  expect(r.executed, JSON.stringify(r.output)).toBe(true);
});
