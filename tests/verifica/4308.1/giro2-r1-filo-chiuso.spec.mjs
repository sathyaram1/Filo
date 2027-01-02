import { test, expect } from '../../fixtures/electron.mjs';
import { finto, chat, metti } from './finto.mjs';

test('r1: «riavvia stanotte» dice di lasciare aperto Filo, che chiuso non riavvia niente', async ({ app }) => {
  await finto(app);
  await metti(app, { finestre: [] });
  const detto = await chat(app, 'quando', 300);
  expect(detto).toContain('corrente');
  expect(detto).toMatch(/(Filo|lasciarmi|lasciami)[^.]*apert|non chiud\w+ Filo/i);
});
