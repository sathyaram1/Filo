import { test, expect } from '../../fixtures/electron.mjs';
import { computer } from './aiuto.mjs';

test('r10: le app dello store non lette per una volta non risultano «di nuovo installate»', async ({ app }) => {
  const pc = await computer(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ salute: { spazio: false } }));
  const tutti = ['Blender', 'Calcolatrice', 'WhatsApp', 'Netflix'].map((nome) => ({ nome }));
  for (const programmi of [tutti, tutti.slice(0, 1), tutti]) { await pc.poi({ programmi }); await pc.giro(); }
  for (let n = 0; n < 3; n++) { await pc.mattina(); await pc.controlla(); }
  expect((await pc.messaggi()).map((m) => m.testo)).toEqual([]);
});
