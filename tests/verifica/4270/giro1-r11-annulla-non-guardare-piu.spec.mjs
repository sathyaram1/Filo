import { test, expect } from '../../fixtures/electron.mjs';
import { computer, MB } from './aiuto.mjs';

test('r11: «Annulla» dopo «Non guardare più» riaccende ciò che aveva spento', async ({ app }) => {
  const pc = await computer(app);
  for (const d of ['Archivio', 'Documents/Vecchie']) pc.scrivi(`${d}/a.zip`, Buffer.alloc(2 * MB, 'a'), 100);
  expect(await pc.notteEMattina()).toBe('detto');
  const [{ id }] = await pc.messaggi();
  const spazio = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).salute.spazio);
  await pc.rispondi(id, 'mai');
  expect(await spazio()).toBe(false);
  expect((await pc.vista(id)).pulsanti.map((p) => p.nome)).toContain('Annulla');
  await pc.rispondi(id, 'annulla');
  expect(await spazio()).toBe(true);
});
