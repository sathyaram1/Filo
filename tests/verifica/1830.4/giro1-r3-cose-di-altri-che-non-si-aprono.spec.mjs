import { test, expect } from '../../fixtures/electron.mjs';
import { proposte, RIMEDI } from './aiuto.mjs';

test('r3 una cosa di altri che non si apre o non risponde non apre il riquadro', async ({ app }) => {
  test.setTimeout(120_000);
  const frasi = ['il cancello non si apre', 'l\'assistenza non risponde', 'la cartella condivisa non si apre', 'il conto non si apre',
    'la lettura del contatore non funziona', 'la chat della banca non funziona'];
  const esiti = await proposte(app, frasi.map((f) => [f, RIMEDI]));
  expect(Object.entries(esiti).filter(([, v]) => v !== null)).toEqual([]);
});
