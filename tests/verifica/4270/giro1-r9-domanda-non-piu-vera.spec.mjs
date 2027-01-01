import { rmSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { computer, MB } from './aiuto.mjs';

const copie = (pc) => ['Archivio', 'Documents/Vecchie'].map((d) => pc.scrivi(`${d}/a.zip`, Buffer.alloc(2 * MB, 'a'), 100));

test('r9: la copia tolta a mano prima del messaggio: niente da chiedere', async ({ app }) => {
  const pc = await computer(app);
  const [, b] = copie(pc);
  await pc.controlla();
  await pc.controlla();
  rmSync(b);
  await pc.mattina();
  expect(await pc.controlla()).not.toBe('detto');
});

test('r9: col messaggio davanti e una copia già tolta, la domanda si chiude', async ({ app }) => {
  const pc = await computer(app);
  const [, b] = copie(pc);
  expect(await pc.notteEMattina()).toBe('detto');
  const [{ id }] = await pc.messaggi();
  rmSync(b);
  await pc.rispondi(id, 'togli');
  expect((await pc.vista(id)).pulsanti).toEqual([]);
});
