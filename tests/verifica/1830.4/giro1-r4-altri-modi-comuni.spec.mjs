import { test, expect } from '../../fixtures/electron.mjs';
import { proposte, RIMEDI } from './aiuto.mjs';

test('r4 il guasto detto al passato, con «nn» o con una precisazione fa nascere la proposta', async ({ app }) => {
  test.setTimeout(120_000);
  const frasi = ['il timer non ha suonato', 'il download non è partito', 'lo zoom nn funziona', 'il timer che ho messo non suona', 'la home non si è aperta'];
  const esiti = await proposte(app, frasi.map((f) => [f, RIMEDI]));
  expect(Object.entries(esiti).filter(([, v]) => v === null).map(([f]) => f)).toEqual([]);
});
