import { test, expect } from '../../fixtures/electron.mjs';
import { proposte } from './aiuto.mjs';

const COME = 'Lo zoom funziona con Ctrl e +: premi i due tasti insieme per ingrandire, oppure usa la rotella del mouse.';

test('r2 il guasto detto chiaro resta una lamentela anche se accanto c\'è una domanda e Filo spiega come funziona', async ({ app }) => {
  test.setTimeout(120_000);
  const esiti = await proposte(app, ['lo zoom non funziona, che faccio?', 'lo zoom non funziona, puoi sistemarlo?'].map((f) => [f, COME]));
  expect(Object.entries(esiti).filter(([, v]) => v === null).map(([f]) => f)).toEqual([]);
});
