import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { computer, MB } from './aiuto.mjs';

test('r3: le cartelle dei clienti dentro un programma non arrivano al modello', async ({ app }) => {
  const pc = await computer(app);
  for (const s of ['ROSSI MARIO SRL', 'Bianchi Anna - divorzio']) pc.scrivi(`.config/GestionaleStudio/${s}/a.bin`, Buffer.alloc(MB, s), 400);
  await pc.poi({
    voci: [{ p: join(pc.casa, '.config', 'GestionaleStudio'), d: 5 * 1024 ** 3, n: 2, m: Date.now() - 400 * 86400000, t: '.bin' }],
    risposte: [JSON.stringify({ guarda: ['v1'], voci: [] }), JSON.stringify({ voci: [{ id: 'v1', programma: 'Gestionale', giudizio: 'non_so' }] })],
  });
  await pc.notteEMattina();
  const detto = await app.evaluate(() => JSON.stringify(globalThis.__pc.chiamate));
  expect(detto).toContain('GestionaleStudio');
  expect(detto).not.toMatch(/ROSSI|Bianchi|divorzio/);
});
