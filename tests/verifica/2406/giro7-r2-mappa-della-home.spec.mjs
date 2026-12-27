// #2406 giro 7, r2 — la mappa della home che Filo legge a ogni messaggio dice cosa fa il clic sul Volume di oggi.
import { test, expect } from '../../fixtures/electron.mjs';

test('r2 a «cosa succede se clicco sul volume» Filo sa che si apre l\'app nella colonna, non un riquadro', async ({ app }) => {
  const mappa = await app.evaluate(() => globalThis.SN_CONST.PROMPTS.filoChatStatic());
  const voci = (mappa.match(/il clic apre: ([^\n]*)/) || ['', ''])[1].split(';').map((v) => v.trim());
  const volume = voci.find((v) => /\bVolume\b/.test(v.split('→')[0]));
  expect(volume, 'la mappa nomina il Volume').toBeTruthy();
  expect(volume.split('→')[1]).toMatch(/colonna/);
});
