import { existsSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { computer, MB } from './aiuto.mjs';

test('r7: la copia nella cartella sincronizzata non se ne va senza dirlo', async ({ app }) => {
  const pc = await computer(app);
  pc.scrivi('Foto 2023/a.zip', Buffer.alloc(2 * MB, 'a'), 100);
  const nuvola = pc.scrivi('OneDrive/Salvate/a.zip', Buffer.alloc(2 * MB, 'a'), 50);
  expect(await pc.notteEMattina()).toBe('detto');
  const [{ id, testo }] = await pc.messaggi();
  const v = await pc.vista(id);
  const avvisa = /sincronizz|altri dispositivi|cloud/i.test([testo, v.perche, ...v.righe.map((r) => r.motivo), ...v.pulsanti.map((p) => p.hover)].join(' '));
  await pc.rispondi(id, 'togli');
  expect(avvisa || existsSync(nuvola)).toBe(true);
});
