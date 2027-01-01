import { test, expect } from '../../fixtures/electron.mjs';
import { computer, MB } from './aiuto.mjs';

test('r15: passati i 30 giorni il messaggio non offre più «Annulla» né «Elimina adesso»', async ({ app }) => {
  const pc = await computer(app);
  for (const d of ['Archivio', 'Documents/Vecchie']) pc.scrivi(`${d}/a.zip`, Buffer.alloc(2 * MB, 'a'), 100);
  expect(await pc.notteEMattina()).toBe('detto');
  const [{ id }] = await pc.messaggi();
  expect((await pc.rispondi(id, 'togli')).ok).toBe(true);
  for (let n = 0; n < 8; n++) await pc.giro();
  expect((await app.evaluate(() => globalThis.SN_SALUTE_MAIN.perPreferenze())).tolti).toEqual([]);
  expect((await pc.vista(id)).pulsanti).toEqual([]);
});
