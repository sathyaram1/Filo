// Verifica #1908 giro 1, r3: fidarsi di un sito dalla chat. Il feedback vuole «Fidarsi di amazon.it?» e «fidati di amazon.it»,
// parole che dicono cosa si sta concedendo; il riquadro fa scrivere «aggiungi amazon.it», come per un elenco qualunque.
import { test, expect } from '../../fixtures/electron.mjs';

const titolo = (r) => r.titolo.map((x) => (typeof x === 'string' ? x : x.dato)).join('');

test('r3 fidarsi di amazon.it: il titolo e le parole dicono «fidarsi»', async ({ app }) => {
  const r = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'IMPOSTA_PREFERENZA', chiave: 'siti_di_cui_ti_fidi', valore: 'aggiungi amazon.it' });
  expect(r.needsConfirm).toBe(3);
  expect(titolo(r.riquadro)).toBe('Fidarsi di amazon.it?');
  expect(r.riquadro.parole).toBe('fidati di amazon.it');
});
