import { test, expect } from '../../fixtures/electron.mjs';
import { proposte, RIMEDI } from './aiuto.mjs';

test('r2 il timer detto con la sua durata, e il guasto all\'imperfetto, fanno nascere la proposta', async ({ app }) => {
  test.setTimeout(120_000);
  const frasi = ['il timer di 5 minuti non ha suonato', 'il timer di 10 minuti non suona', 'il timer messo prima non ha suonato',
    'il timer non suonava', 'lo zoom non funzionava'];
  const esiti = await proposte(app, frasi.map((f) => [f, RIMEDI]));
  expect(Object.entries(esiti).filter(([, v]) => v === null).map(([f]) => f)).toEqual([]);
});
